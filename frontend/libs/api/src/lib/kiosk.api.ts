import { inject, Injectable } from '@angular/core';
import { ApiHttp, idempotencyKey } from './http';
import {
  CheckInResponse,
  IdentifyRequest,
  IdentifyResponse,
  KioskCheckInRequest,
} from './models';

/** Kiosk endpoints, authenticated with the device key from `QMS_API_CONFIG`. */
@Injectable({ providedIn: 'root' })
export class KioskApi {
  private readonly http = inject(ApiHttp);

  /** API-D01. 404 when the MRN is unknown. */
  identify(request: IdentifyRequest): Promise<IdentifyResponse> {
    return this.http.post<IdentifyResponse>('/device/kiosk/identify', request, {
      headers: this.deviceHeaders(),
    });
  }

  /**
   * API-D02. Resolves with 201 data; rejects with `ApiError` `ALREADY_CHECKED_IN` (409, carries
   * `problem.tracker_token`) or `BEFORE_WINDOW` (425, carries `problem.opens_at`).
   */
  checkIn(request: KioskCheckInRequest): Promise<CheckInResponse> {
    return this.http.post<CheckInResponse>('/device/kiosk/check-in', request, {
      headers: { ...this.deviceHeaders(), 'Idempotency-Key': idempotencyKey() },
    });
  }

  private deviceHeaders(): Record<string, string | undefined> {
    return { 'X-Device-Key': this.http.config.deviceKey };
  }
}
