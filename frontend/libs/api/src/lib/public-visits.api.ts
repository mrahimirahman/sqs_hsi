import { inject, Injectable } from '@angular/core';
import { ApiHttp } from './http';
import { CheckInResponse, PublicCheckInRequest, VisitView } from './models';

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
}
