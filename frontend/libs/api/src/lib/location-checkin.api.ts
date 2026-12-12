import { inject, Injectable } from '@angular/core';
import { ApiHttp } from './http';
import { Language, SelfCheckInResponse } from './models';
import { StaffSession } from './staff.api';

/** API-P18 (read): whether "Daftar masuk sekarang — anda di hospital" is offered for this token now. */
export interface LocationCheckInStatus {
  enabled: boolean;
  eligible: boolean;
  opens_at?: string | null;
  already_checked_in: boolean;
  radius_m: number;
  max_accuracy_m: number;
  self_payment: boolean;
}

/**
 * API-P18: one browser fix, sent once. The server computes the distance and never stores the coordinates
 * (docs/spec/08 §5). `location_code` / `poster_code` come from the poster on `/daftar`; omitted on the tracker.
 */
export interface LocationCheckInRequest {
  latitude: number;
  longitude: number;
  accuracy_m: number;
  language?: Language;
  declared_categories?: string[];
  location_code?: string;
  poster_code?: string;
}

/** API-A24: the facility geofence (admin). */
export interface GeofenceConfig {
  facility: string;
  enabled: boolean;
  latitude?: number | null;
  longitude?: number | null;
  radius_m: number;
  default_radius_m: number;
  max_accuracy_m: number;
  min_radius_m: number;
  max_radius_m: number;
}

export interface GeofenceUpdate {
  enabled?: boolean;
  latitude?: number | null;
  longitude?: number | null;
  radius_m?: number;
}

/** Problem codes of API-P18 (problem extras: OUTSIDE_GEOFENCE → distance_m, radius_m; LOW_ACCURACY → accuracy_m, max_accuracy_m). */
export const LocationCheckInCodes = {
  OutsideGeofence: 'OUTSIDE_GEOFENCE',
  LowAccuracy: 'LOW_ACCURACY',
  GeofenceDisabled: 'GEOFENCE_DISABLED',
} as const;

/** Phone check-in by location (API-P18) and its admin geofence (API-A24). */
@Injectable({ providedIn: 'root' })
export class LocationCheckInApi {
  private readonly http = inject(ApiHttp);
  private readonly session = inject(StaffSession);

  /** API-P18 GET. Lookup token (pa_) or the tracker token of a PLANNED visit. */
  status(token: string): Promise<LocationCheckInStatus> {
    return this.http.get<LocationCheckInStatus>(`/public/location-check-in/${encodeURIComponent(token)}`);
  }

  /** API-P18 POST. 201 → `ticket` set; 202 → `payment.pay_url` to open on this phone. */
  checkIn(token: string, request: LocationCheckInRequest): Promise<SelfCheckInResponse> {
    return this.http.post<SelfCheckInResponse>(`/public/location-check-in/${encodeURIComponent(token)}`, request);
  }

  /** API-A24 GET (ADMIN or MANAGEMENT). */
  geofence(): Promise<GeofenceConfig> {
    return this.http.get<GeofenceConfig>('/admin/facility/geofence', { headers: this.session.authHeaders() });
  }

  /** API-A24 PUT (ADMIN). Omitted fields stay unchanged. */
  updateGeofence(request: GeofenceUpdate): Promise<GeofenceConfig> {
    return this.http.put<GeofenceConfig>('/admin/facility/geofence', request, { headers: this.session.authHeaders() });
  }
}
