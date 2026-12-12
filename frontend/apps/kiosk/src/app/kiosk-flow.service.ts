import { computed, inject, Injectable, signal } from '@angular/core';
import {
  ApiError,
  IdentifyResponse,
  JourneyStepView,
  KioskApi,
  PaymentView,
  ProblemCodes,
  SelfCheckInResponse,
  PublicVisitsApi,
  RedirectRef,
  SeriesRef,
  VisitGroup,
} from '@hqs/api';
import { I18nService } from '@hqs/i18n';
import { environment } from '../environments/environment';

export type KioskStep = 'welcome' | 'identify' | 'result' | 'payment' | 'ticket';

export interface KioskTicket {
  ticket: string;
  journey: JourneyStepView[];
  tracker_token: string;
  tracker_url: string;
  issued_at?: string;
  /** Series (pangkal) the number belongs to; absent for an existing ticket (409). */
  series?: SeriesRef | null;
  /** True when the visit already existed (HTTP 409) and we are only showing the number again. */
  existing: boolean;
  /** Official HIS receipt when the fee was paid at this kiosk (docs/spec/13). */
  receipt_no?: string | null;
  /** Fee zero at the HIS: no payment was needed. */
  exempt?: boolean;
  /** REQ-62: the family group after "Daftar ahli keluarga seterusnya"; the slip lists every member's number. */
  group?: VisitGroup | null;
}

/**
 * The kiosk's two-step flow as a small state machine: welcome -> identify (MRN) -> result ->
 * ticket. Holds the API results and the current error; screens render from these signals.
 */
@Injectable({ providedIn: 'root' })
export class KioskFlow {
  private readonly kioskApi = inject(KioskApi);
  private readonly publicApi = inject(PublicVisitsApi);
  private readonly i18n = inject(I18nService);

  readonly step = signal<KioskStep>('welcome');
  readonly busy = signal(false);
  readonly identified = signal<IdentifyResponse | null>(null);
  readonly ticket = signal<KioskTicket | null>(null);
  readonly error = signal<ApiError | null>(null);
  /** The pending self-check-in payment while the patient pays on the phone (docs/spec/13 §6). */
  readonly payment = signal<PaymentView | null>(null);
  /** Clock for the payment screen countdown; advanced on every poll. */
  readonly now = signal(Date.now());
  private pollTimer: ReturnType<typeof setInterval> | undefined;
  /** Categories the patient declared on the result screen (e.g. BLOOD_DONOR), sent on check-in. */
  readonly declared = signal<string[]>([]);
  /** REQ-62: the tracker token of the family member registered just before; the next check-in joins their group. */
  readonly groupToken = signal<string | null>(null);
  /** Set by a 422 REDIRECT on check-in; the identify response's `redirect` otherwise applies. */
  private readonly checkInRedirect = signal<RedirectRef | null>(null);

  /** The department does not take a number here (EC-24): the kiosk shows the message instead. */
  readonly redirect = computed<RedirectRef | null>(
    () => this.checkInRedirect() ?? this.identified()?.redirect ?? null,
  );

  /** When check-in opens, from the identify response or a 425 problem. */
  readonly opensAt = computed(() => {
    const err = this.error();
    if (err?.is(ProblemCodes.BeforeWindow) && err.problem.opens_at) return err.problem.opens_at;
    return this.identified()?.opens_at ?? null;
  });

  readonly canCheckIn = computed(() => {
    const id = this.identified();
    if (!id || this.busy() || this.redirect()) return false;
    return id.eligible || id.already_checked_in === true;
  });

  /** Both welcome choices lead to MRN entry until the MyKad reader and QR scanner are wired. */
  begin(): void {
    this.clearSelection();
    this.error.set(null);
    this.identified.set(null);
    this.ticket.set(null);
    this.step.set('identify');
  }

  async identify(mrn: string): Promise<void> {
    const value = mrn.trim().toUpperCase();
    if (!value || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    this.clearSelection();
    try {
      this.identified.set(await this.kioskApi.identify({ mrn: value }));
      this.step.set('result');
    } catch (err) {
      this.error.set(ApiError.from(err));
    } finally {
      this.busy.set(false);
    }
  }

  async checkIn(): Promise<void> {
    const id = this.identified();
    if (!id || this.busy()) return;
    if (id.self_payment) {
      await this.selfCheckIn();
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      const res = await this.kioskApi.checkIn({
        identify_ref: id.identify_ref,
        language: this.i18n.lang(),
        print: true,
        ...(this.declared().length ? { declared_categories: this.declared() } : {}),
        ...(this.groupToken() ? { group_token: this.groupToken()! } : {}),
      });
      this.ticket.set({
        ticket: res.ticket,
        journey: res.journey,
        tracker_token: res.tracker_token,
        tracker_url: res.tracker_url ?? trackerUrl(res.tracker_token),
        issued_at: res.print_payload?.issued_at,
        series: res.series ?? null,
        existing: false,
        group: res.group ?? null,
      });
      this.step.set('ticket');
    } catch (err) {
      const apiError = ApiError.from(err);
      if (apiError.is(ProblemCodes.AlreadyCheckedIn) && apiError.problem.tracker_token) {
        await this.showExisting(apiError.problem.tracker_token, apiError);
      } else if (apiError.is(REDIRECT_CODE)) {
        this.checkInRedirect.set(redirectFrom(apiError, id.redirect));
      } else {
        this.error.set(apiError);
      }
    } finally {
      this.busy.set(false);
    }
  }

  /**
   * Self-check-in with payment (API-D10): the number at once when the HIS says the fee is zero, otherwise the
   * payment screen with the iPayment QR and a 2 s poll until the number is issued or the payment ends.
   */
  async selfCheckIn(): Promise<void> {
    const id = this.identified();
    if (!id || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const res = await this.kioskApi.selfCheckIn({
        identify_ref: id.identify_ref,
        language: this.i18n.lang(),
        ...(this.declared().length ? { declared_categories: this.declared() } : {}),
        ...(this.groupToken() ? { group_token: this.groupToken()! } : {}),
      });
      this.applySelfCheckIn(res);
    } catch (err) {
      const apiError = ApiError.from(err);
      if (apiError.is(ProblemCodes.AlreadyCheckedIn) && apiError.problem.tracker_token) {
        await this.showExisting(apiError.problem.tracker_token, apiError);
      } else if (apiError.is(REDIRECT_CODE)) {
        this.checkInRedirect.set(redirectFrom(apiError, id.redirect));
      } else {
        this.error.set(apiError);
      }
    } finally {
      this.busy.set(false);
    }
  }

  /** Batal on the payment screen: cancel the pending payment and return to the result screen. */
  async cancelPayment(): Promise<void> {
    const p = this.payment();
    this.stopPolling();
    if (p && p.state === 'PENDING') {
      try {
        await this.kioskApi.cancelPayment(p.intent_id);
      } catch {
        // the sweep expires it; the patient is going to the counter anyway
      }
    }
    this.payment.set(null);
    this.error.set(null);
    this.step.set('result');
  }

  private applySelfCheckIn(res: SelfCheckInResponse): void {
    this.now.set(Date.now());
    if (res.ticket) {
      this.stopPolling();
      this.payment.set(null);
      this.ticket.set({
        ticket: res.ticket,
        journey: res.journey ?? [],
        tracker_token: res.tracker_token ?? '',
        tracker_url: res.tracker_url ?? (res.tracker_token ? trackerUrl(res.tracker_token) : ''),
        issued_at: res.issued_at ?? undefined,
        series: res.series ?? null,
        existing: false,
        receipt_no: res.payment.receipt_no ?? null,
        exempt: res.payment.exempt,
        group: res.group ?? null,
      });
      this.step.set('ticket');
      return;
    }
    this.payment.set(res.payment);
    this.step.set('payment');
    if (res.payment.state === 'PENDING') this.startPolling(res.payment.intent_id);
    else this.stopPolling();
  }

  private startPolling(intentId: string): void {
    this.stopPolling();
    this.pollTimer = setInterval(() => void this.poll(intentId), environment.paymentPollMs ?? 2000);
  }

  private async poll(intentId: string): Promise<void> {
    try {
      const res = await this.kioskApi.payment(intentId);
      if (this.step() !== 'payment') {
        this.stopPolling();
        return;
      }
      this.applySelfCheckIn(res);
    } catch (err) {
      this.error.set(ApiError.from(err));
    }
  }

  private stopPolling(): void {
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = undefined;
  }

  /** Toggle a declarable category (verified at the counter). */
  toggleDeclared(code: string): void {
    this.declared.update((list) =>
      list.includes(code) ? list.filter((c) => c !== code) : [...list, code],
    );
  }

  /**
   * REQ-62 "Daftar ahli keluarga seterusnya": back to the MRN screen with the ticket just issued as the family anchor,
   * so the next visit joins its group (the slip then lists both numbers).
   */
  addFamilyMember(): void {
    const current = this.ticket();
    if (!current?.tracker_token || current.existing) return;
    this.stopPolling();
    this.payment.set(null);
    this.clearSelection();
    this.groupToken.set(current.tracker_token);
    this.error.set(null);
    this.identified.set(null);
    this.ticket.set(null);
    this.step.set('identify');
  }

  reset(): void {
    this.stopPolling();
    this.payment.set(null);
    this.groupToken.set(null);
    this.clearSelection();
    this.busy.set(false);
    this.error.set(null);
    this.identified.set(null);
    this.ticket.set(null);
    this.step.set('welcome');
  }

  back(): void {
    this.error.set(null);
    if (this.step() === 'payment') {
      void this.cancelPayment();
      return;
    }
    if (this.step() === 'result') this.step.set('identify');
    else this.reset();
  }

  private clearSelection(): void {
    this.declared.set([]);
    this.checkInRedirect.set(null);
  }

  /** 409: the visit exists; fetch its tracker view to show the ticket that was issued earlier. */
  private async showExisting(token: string, original: ApiError): Promise<void> {
    try {
      const visit = await this.publicApi.getVisit(token);
      this.ticket.set({
        ticket: visit.ticket,
        journey: visit.journey,
        tracker_token: token,
        tracker_url: trackerUrl(token),
        existing: true,
      });
      this.step.set('ticket');
    } catch {
      this.error.set(original);
    }
  }
}

/** Problem code of a 422 when the department registers elsewhere (EC-24). */
export const REDIRECT_CODE = 'REDIRECT';

/** The redirect message from a 422 problem body, falling back to the identify response's. */
function redirectFrom(err: ApiError, fallback?: RedirectRef | null): RedirectRef {
  const problem = err.problem as unknown as Record<string, unknown>;
  const text = (key: string) =>
    typeof problem[key] === 'string' ? (problem[key] as string) : undefined;
  const message_ms = text('message_ms') ?? fallback?.message_ms;
  const message_en = text('message_en') ?? fallback?.message_en;
  return { message_ms: message_ms ?? err.problem.detail, message_en: message_en ?? err.problem.detail };
}

/** Tracker link for a token, matching the backend's `public-base-url + /t/<token>`. */
export function trackerUrl(token: string): string {
  const base =
    environment.trackerBaseUrl ||
    (typeof location !== 'undefined' ? location.origin : '');
  return `${base.replace(/\/+$/, '')}/t/${encodeURIComponent(token)}`;
}
