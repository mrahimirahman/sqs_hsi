import { inject, Injectable } from '@angular/core';
import { ApiHttp } from './http';
import {
  CheckInResponse,
  CompanionCreated,
  CompanionList,
  LookupRequest,
  LookupResponse,
  PhoneSelfCheckInRequest,
  PublicCheckInRequest,
  PushConfig,
  PushSubscriptionRequest,
  SelfCheckInResponse,
  VisitGroup,
  VisitView,
} from './models';

/** Patient endpoints: opaque same-day token in the path, no other credential. */
@Injectable({ providedIn: 'root' })
export class PublicVisitsApi {
  private readonly http = inject(ApiHttp);

  /** API-P03. Rejects with `ApiError` code `TOKEN_EXPIRED` (HTTP 410) once the link is dead. */
  getVisit(token: string): Promise<VisitView> {
    return this.http.get<VisitView>(`/public/visits/${encodeURIComponent(token)}`);
  }

  /** API-P04. URL of the tracker SSE stream, for `@hqs/sse` (no headers needed). */
  streamUrl(token: string): string {
    return this.http.url(`/public/visits/${encodeURIComponent(token)}/stream`);
  }

  /** API-P02. Self check-in with an appointment token or kiosk QR payload. */
  checkIn(request: PublicCheckInRequest): Promise<CheckInResponse> {
    return this.http.post<CheckInResponse>('/public/check-in', request);
  }

  /** API-P01 (SCR-10). Rejects 403 on a wrong poster code, NOT_FOUND, TOO_MANY_ATTEMPTS (429). */
  lookup(request: LookupRequest): Promise<LookupResponse> {
    return this.http.post<LookupResponse>('/public/appointments/lookup', request);
  }

  /** API-P07. The VAPID public key the browser subscribes with; `enabled` false when push is not configured. */
  pushConfig(): Promise<PushConfig> {
    return this.http.get<PushConfig>('/public/push/config');
  }

  /** API-P07. Register (201) or refresh (200) this browser's subscription for the visit. */
  subscribePush(token: string, request: PushSubscriptionRequest): Promise<{ subscription_id: string }> {
    return this.http.post<{ subscription_id: string }>(`/public/visits/${encodeURIComponent(token)}/push-subscription`, request);
  }

  /**
   * API-P17. "Remind me about future appointments": keep this browser's subscription against the visit's
   * patient for the day-before reminder; 201 registered, 200 refreshed, 409 TOO_MANY_SUBSCRIPTIONS.
   */
  subscribeReminders(
    token: string,
    request: PushSubscriptionRequest,
  ): Promise<{ subscription_id: string; reminders: boolean }> {
    return this.http.post<{ subscription_id: string; reminders: boolean }>(
      `/public/visits/${encodeURIComponent(token)}/reminder-subscription`,
      request,
    );
  }

  /** API-P17 DELETE. No more reminders on this browser for this patient (204). */
  unsubscribeReminders(token: string, endpoint: string): Promise<void> {
    return this.http.delete<void>(
      `/public/visits/${encodeURIComponent(token)}/reminder-subscription`,
      undefined,
      { endpoint },
    );
  }

  /** API-P19. "Share with a companion": a read-only link; 409 TOO_MANY_COMPANIONS, 403 with a companion link. */
  createCompanion(token: string): Promise<CompanionCreated> {
    return this.http.post<CompanionCreated>(`/public/visits/${encodeURIComponent(token)}/companions`, {});
  }

  /** API-P19 GET. The visit's companion links (no URLs). */
  listCompanions(token: string): Promise<CompanionList> {
    return this.http.get<CompanionList>(`/public/visits/${encodeURIComponent(token)}/companions`);
  }

  /** API-P19 DELETE. Revoke one companion link (204). */
  revokeCompanion(token: string, companionId: string): Promise<void> {
    return this.http.delete<void>(
      `/public/visits/${encodeURIComponent(token)}/companions/${encodeURIComponent(companionId)}`,
    );
  }

  /** API-P15. 201 → `ticket` set; 202 → only `payment` with the pay_url to open on this phone. */
  selfCheckIn(request: PhoneSelfCheckInRequest): Promise<SelfCheckInResponse> {
    return this.http.post<SelfCheckInResponse>('/public/self-checkin', request);
  }

  /** API-P20 (REQ-62). The family group with a tracker token per member; the patient's own token only (403 for a companion). */
  group(token: string): Promise<VisitGroup> {
    return this.http.get<VisitGroup>(`/public/visits/${encodeURIComponent(token)}/group`);
  }
}
