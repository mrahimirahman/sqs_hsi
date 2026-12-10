import { computed, inject, Injectable, signal } from '@angular/core';
import {
  ApiError,
  IdentifyResponse,
  JourneyStepView,
  KioskApi,
  ProblemCodes,
  PublicVisitsApi,
  RedirectRef,
  SeriesRef,
} from '@hqs/api';
import { I18nService } from '@hqs/i18n';
import { environment } from '../environments/environment';

export type KioskStep = 'welcome' | 'identify' | 'result' | 'ticket';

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
  /** Categories the patient declared on the result screen (e.g. BLOOD_DONOR), sent on check-in. */
  readonly declared = signal<string[]>([]);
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
    this.busy.set(true);
    this.error.set(null);
    try {
      const res = await this.kioskApi.checkIn({
        identify_ref: id.identify_ref,
        language: this.i18n.lang(),
        print: true,
        ...(this.declared().length ? { declared_categories: this.declared() } : {}),
      });
      this.ticket.set({
        ticket: res.ticket,
        journey: res.journey,
        tracker_token: res.tracker_token,
        tracker_url: res.tracker_url ?? trackerUrl(res.tracker_token),
        issued_at: res.print_payload?.issued_at,
        series: res.series ?? null,
        existing: false,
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

  /** Toggle a declarable category (verified at the counter). */
  toggleDeclared(code: string): void {
    this.declared.update((list) =>
      list.includes(code) ? list.filter((c) => c !== code) : [...list, code],
    );
  }

  reset(): void {
    this.clearSelection();
    this.busy.set(false);
    this.error.set(null);
    this.identified.set(null);
    this.ticket.set(null);
    this.step.set('welcome');
  }

  back(): void {
    this.error.set(null);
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
