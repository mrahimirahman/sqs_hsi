import { computed, inject, Injectable, signal } from '@angular/core';
import { ApiHttp, idempotencyKey } from './http';
import {
  ArrivalResponse,
  DevLoginRequest,
  EntryResponse,
  NextPreview,
  PharmacyStage,
  ServicePointStateResponse,
  StaffIdentity,
  StationQueueView,
  TokenResponse,
} from './models';

const TOKEN_KEY = 'hqs.staff.token';

/** Holds the staff JWT (dev login) in memory and sessionStorage. */
@Injectable({ providedIn: 'root' })
export class StaffSession {
  private readonly stored = signal<TokenResponse | null>(readStored());

  readonly token = computed(() => this.stored()?.access_token ?? null);
  readonly expiresAt = computed(() => this.stored()?.expires_at ?? null);
  readonly isLoggedIn = computed(() => {
    const t = this.stored();
    return !!t && new Date(t.expires_at).getTime() > Date.now();
  });

  set(token: TokenResponse): void {
    this.stored.set(token);
    try {
      sessionStorage.setItem(TOKEN_KEY, JSON.stringify(token));
    } catch {
      // storage unavailable; the in-memory signal still carries the token
    }
  }

  clear(): void {
    this.stored.set(null);
    try {
      sessionStorage.removeItem(TOKEN_KEY);
    } catch {
      // ignore
    }
  }

  /** Headers for a fetch-based SSE stream or any raw request. */
  authHeaders(): Record<string, string> {
    const token = this.token();
    return token ? { Authorization: `Bearer ${token}` } : {};
  }
}

/** Staff commands (JWT). Each command sends an `Idempotency-Key`. */
@Injectable({ providedIn: 'root' })
export class StaffApi {
  private readonly http = inject(ApiHttp);
  readonly session = inject(StaffSession);

  /** API-S20 (dev profile only). Stores the token in the session. */
  async devLogin(request: DevLoginRequest): Promise<TokenResponse> {
    const token = await this.http.post<TokenResponse>('/auth/dev-login', request);
    this.session.set(token);
    return token;
  }

  /** API-S18. */
  me(): Promise<StaffIdentity> {
    return this.http.get<StaffIdentity>('/staff/me', { headers: this.auth() });
  }

  /** API-S01. */
  stationQueue(stationId: string): Promise<StationQueueView> {
    return this.http.get<StationQueueView>(
      `/staff/stations/${encodeURIComponent(stationId)}/queue`,
      { headers: this.auth() },
    );
  }

  /** API-S02. Needs the Authorization header: use the fetch-based reader of `@hqs/sse`. */
  stationStreamUrl(stationId: string): string {
    return this.http.url(`/staff/stations/${encodeURIComponent(stationId)}/stream`);
  }

  /** API-S03. Resolves `null` when nobody is eligible (HTTP 204). */
  callNext(servicePointId: string): Promise<EntryResponse | null> {
    return this.http.post<EntryResponse | null>(
      `/staff/service-points/${encodeURIComponent(servicePointId)}/call-next`,
      {},
      { headers: this.command() },
    );
  }

  /** API-S23: the room goes on break ("Rehat"); call-next answers 409 `SERVICE_POINT_PAUSED` until resumed. */
  pause(servicePointId: string, reason?: string): Promise<ServicePointStateResponse> {
    return this.http.post<ServicePointStateResponse>(
      `/staff/service-points/${encodeURIComponent(servicePointId)}/pause`,
      reason ? { reason } : {},
      { headers: this.command() },
    );
  }

  /** API-S24: the break ends. */
  resume(servicePointId: string): Promise<ServicePointStateResponse> {
    return this.http.post<ServicePointStateResponse>(
      `/staff/service-points/${encodeURIComponent(servicePointId)}/resume`,
      {},
      { headers: this.command() },
    );
  }

  /** API-S25: who call-next would pick now (server's selector, no side effects) and the break state. */
  nextPreview(servicePointId: string): Promise<NextPreview> {
    return this.http.get<NextPreview>(
      `/staff/service-points/${encodeURIComponent(servicePointId)}/next-preview`,
      { headers: this.auth() },
    );
  }

  /** API-S04. */
  recall(entryId: string): Promise<EntryResponse> {
    return this.entryCommand(entryId, 'recall');
  }

  /** API-S05. */
  skip(entryId: string): Promise<EntryResponse> {
    return this.entryCommand(entryId, 'skip');
  }

  /** API-S06. */
  noShow(entryId: string): Promise<EntryResponse> {
    return this.entryCommand(entryId, 'no-show');
  }

  /** API-S07. */
  serveStart(entryId: string): Promise<EntryResponse> {
    return this.entryCommand(entryId, 'serve-start');
  }

  /** API-S08. */
  serveComplete(entryId: string): Promise<EntryResponse> {
    return this.entryCommand(entryId, 'serve-complete');
  }

  /** API-S21 (EC-23): change the visit's priority category, e.g. to STANDARD when no card is shown. */
  changeCategory(visitId: string, category: string, reason: string): Promise<{ visit_id: string; ticket: string; series: string; category: string }> {
    return this.http.post(
      `/staff/visits/${encodeURIComponent(visitId)}/category`,
      { category, reason },
      { headers: this.command() },
    );
  }

  /** API-S22 (REQ-43): the ticket QR scanned at a station's counter, or a typed ticket number. Idempotent. */
  arrive(stationId: string, qrPayload: string): Promise<ArrivalResponse> {
    return this.http.post<ArrivalResponse>(
      `/staff/stations/${encodeURIComponent(stationId)}/arrivals`,
      { qr_payload: qrPayload },
      { headers: this.command() },
    );
  }

  /** API-S17. */
  pharmacyStage(
    entryId: string,
    stage: Extract<PharmacyStage, 'SCREENING' | 'PREPARATION' | 'READY'>,
  ): Promise<EntryResponse> {
    return this.http.post<EntryResponse>(
      `/staff/pharmacy/entries/${encodeURIComponent(entryId)}/stage`,
      { stage },
      { headers: this.command() },
    );
  }

  private entryCommand(entryId: string, action: string): Promise<EntryResponse> {
    return this.http.post<EntryResponse>(
      `/staff/entries/${encodeURIComponent(entryId)}/${action}`,
      {},
      { headers: this.command() },
    );
  }

  private auth(): Record<string, string | undefined> {
    return this.session.authHeaders();
  }

  private command(): Record<string, string | undefined> {
    return { ...this.auth(), 'Idempotency-Key': idempotencyKey() };
  }
}

function readStored(): TokenResponse | null {
  try {
    const raw = sessionStorage.getItem(TOKEN_KEY);
    return raw ? (JSON.parse(raw) as TokenResponse) : null;
  } catch {
    return null;
  }
}
