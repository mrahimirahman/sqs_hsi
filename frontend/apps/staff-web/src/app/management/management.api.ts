import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { ApiError, ApiHttp, StaffSession } from '@hqs/api';
import { firstValueFrom } from 'rxjs';

/** Station as the analytics endpoints return it (API-A22, API-A13). */
export interface StationInfo {
  id: string;
  name_bm: string;
  name_en: string;
  type?: string | null;
  department?: string | null;
}

export type CapacityAlertKind = 'WAIT' | 'QUEUE_LENGTH';

/** One capacity alert (API-A22, API-S26). WAIT values are minutes, QUEUE_LENGTH values are WAITING entries. */
export interface CapacityAlert {
  id: number;
  station: StationInfo;
  kind: CapacityAlertKind;
  value: number;
  peak_value: number;
  threshold: number;
  raised_at: string;
  cleared_at?: string | null;
  cleared_value?: number | null;
  active: boolean;
}

export interface CapacityAlerts {
  active: CapacityAlert[];
  history: CapacityAlert[];
  from: string;
  to: string;
}

/** Thresholds of one station (absent = off) with its current load. */
export interface CapacityThreshold {
  station: StationInfo;
  wait_alert_minutes?: number | null;
  queue_length_alert?: number | null;
  waiting: number;
  longest_wait_min: number;
  active_kinds: CapacityAlertKind[];
}

/** EV-17 / EV-18 payload on the staff stream. */
export interface CapacityAlertEvent {
  alert_id?: number;
  station_id?: string;
  station_name?: { ms?: string; en?: string };
  kind?: CapacityAlertKind;
  value?: number;
  threshold?: number;
  active?: boolean;
  raised_at?: string;
  cleared_at?: string;
  at?: string;
}

/** One aggregate of the satisfaction report; `date` or `station` is absent where it does not apply. */
export interface SatisfactionStat {
  date?: string;
  station?: StationInfo;
  ratings: number;
  average?: number | null;
  /** Count of scores 1..5. */
  distribution: number[];
  completed_visits: number;
  response_rate?: number | null;
}

export interface SatisfactionReport {
  from: string;
  to: string;
  totals: SatisfactionStat;
  stations: SatisfactionStat[];
  days: SatisfactionStat[];
  rows: SatisfactionStat[];
}

export interface DateRange {
  from?: string;
  to?: string;
}

/** One station × weekday × hour of the historical wait profile (API-A25, spec/02 §7.1); minutes. */
export interface WaitProfileRow {
  station_id: string;
  dow: number;
  hour: number;
  samples: number;
  days: number;
  service_median_min?: number | null;
  service_p80_min?: number | null;
  wait_samples: number;
  wait_median_min?: number | null;
  wait_p80_min?: number | null;
  throughput_per_hour?: number | null;
  open_points?: number | null;
}

export interface WaitProfile {
  window_from?: string | null;
  window_to?: string | null;
  built_at?: string | null;
  history_weeks: number;
  rows: WaitProfileRow[];
}

export interface WaitProfileBuild {
  window_from: string;
  window_to: string;
  history_weeks: number;
  stations: number;
  rows: number;
  built_at: string;
}

/**
 * Management endpoints of the staff console: capacity alerts (API-A22 admin, API-S26 staff) and the
 * satisfaction report (API-A13 type satisfaction, JSON and CSV).
 */
@Injectable({ providedIn: 'root' })
export class ManagementApi {
  private readonly http = inject(ApiHttp);
  private readonly raw = inject(HttpClient);
  private readonly session = inject(StaffSession);

  /** API-A22: active alerts and the history (default last 7 days). */
  capacityAlerts(params: { from?: string; to?: string } = {}): Promise<CapacityAlerts> {
    return this.http.get<CapacityAlerts>('/admin/capacity-alerts', { headers: this.session.authHeaders(), params });
  }

  /** API-A22: thresholds per station with the current load. */
  capacityThresholds(): Promise<CapacityThreshold[]> {
    return this.http.get<CapacityThreshold[]>('/admin/capacity-alerts/thresholds', { headers: this.session.authHeaders() });
  }

  /** API-A22: null switches a threshold off (ADMIN). */
  putCapacityThresholds(
    stationId: string,
    body: { wait_alert_minutes: number | null; queue_length_alert: number | null },
  ): Promise<CapacityThreshold> {
    return this.http.put<CapacityThreshold>(`/admin/capacity-alerts/thresholds/${encodeURIComponent(stationId)}`, body, {
      headers: this.session.authHeaders(),
    });
  }

  /** API-S26: the station's active alerts (call panel banner). */
  stationAlerts(stationId: string): Promise<CapacityAlert[]> {
    return this.http.get<CapacityAlert[]>(`/staff/stations/${encodeURIComponent(stationId)}/capacity-alerts`, {
      headers: this.session.authHeaders(),
    });
  }

  /** API-A13 satisfaction report; dates as YYYY-MM-DD (default the last 7 days). */
  satisfaction(range: DateRange = {}): Promise<SatisfactionReport> {
    return this.http.get<SatisfactionReport>('/admin/reports/satisfaction', { headers: this.session.authHeaders(), params: { ...range } });
  }

  /** API-A13 satisfaction report as CSV text. */
  async satisfactionCsv(range: DateRange = {}): Promise<string> {
    const params: Record<string, string> = { format: 'csv' };
    if (range.from) params['from'] = range.from;
    if (range.to) params['to'] = range.to;
    try {
      return await firstValueFrom(
        this.raw.get(this.http.url('/admin/reports/satisfaction'), {
          headers: this.session.authHeaders(),
          params,
          responseType: 'text',
        }),
      );
    } catch (err) {
      throw ApiError.from(err);
    }
  }

  /** API-A25: the historical wait profile of a station, optionally one ISO weekday (1 = Monday). */
  waitProfile(station: string, dow?: number): Promise<WaitProfile> {
    return this.http.get<WaitProfile>('/admin/wait-profile', { headers: this.session.authHeaders(), params: { station, dow } });
  }

  /** API-A26: rebuild the profile now (ADMIN). */
  rebuildWaitProfile(): Promise<WaitProfileBuild> {
    return this.http.post<WaitProfileBuild>('/admin/wait-profile/rebuild', {}, { headers: this.session.authHeaders() });
  }
}
