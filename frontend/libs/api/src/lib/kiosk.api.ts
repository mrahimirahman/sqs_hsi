import { inject, Injectable } from '@angular/core';
import { ApiHttp, idempotencyKey } from './http';
import {
  CheckInResponse,
  IdentifyRequest,
  IdentifyResponse,
  KioskCheckInRequest,
  SelfCheckInRequest,
  SelfCheckInResponse,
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

  /** API-D10: 201 → number issued (`ticket` set), 202 → payment pending. Rejects as checkIn, plus COUNTER_REQUIRED (409). */
  selfCheckIn(request: SelfCheckInRequest): Promise<SelfCheckInResponse> {
    return this.http.post<SelfCheckInResponse>('/device/kiosk/self-checkin', request, {
      headers: this.deviceHeaders(),
    });
  }

  /** API-D11: poll while the patient pays on the phone. */
  payment(intentId: string): Promise<SelfCheckInResponse> {
    return this.http.get<SelfCheckInResponse>(`/device/kiosk/payments/${encodeURIComponent(intentId)}`, {
      headers: this.deviceHeaders(),
    });
  }

  /** API-D12. */
  cancelPayment(intentId: string): Promise<SelfCheckInResponse> {
    return this.http.post<SelfCheckInResponse>(`/device/kiosk/payments/${encodeURIComponent(intentId)}/cancel`, {}, {
      headers: this.deviceHeaders(),
    });
  }

  private deviceHeaders(): Record<string, string | undefined> {
    return { 'X-Device-Key': this.http.config.deviceKey };
  }
}
