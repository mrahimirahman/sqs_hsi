import { inject, Injectable } from '@angular/core';
import { ApiHttp } from './http';
import {
  CheckInResponse,
  LookupRequest,
  LookupResponse,
  PhoneSelfCheckInRequest,
  PublicCheckInRequest,
  SelfCheckInResponse,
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

  /** API-P15. 201 → `ticket` set; 202 → only `payment` with the pay_url to open on this phone. */
  selfCheckIn(request: PhoneSelfCheckInRequest): Promise<SelfCheckInResponse> {
    return this.http.post<SelfCheckInResponse>('/public/self-checkin', request);
  }
}
