import { inject, Injectable } from '@angular/core';
import { ApiHttp } from './http';
import {
  ConfigSnapshot,
  FacilityNumbering,
  IntegrationHealth,
  IssuingLocationConfig,
  JourneyRuleConfig,
  KpiSummary,
  PriorityCategoryConfig,
  SeriesPreview,
  SeriesPreviewRequest,
  ServicePointConfig,
  StationConfig,
  StationSettingsRequest,
  TicketSeriesConfig,
  TicketSeriesRuleConfig,
} from './models';
import { StaffSession } from './staff.api';

/** Admin and integration endpoints (staff JWT, ADMIN or MANAGEMENT role). */
@Injectable({ providedIn: 'root' })
export class AdminApi {
  private readonly http = inject(ApiHttp);
  private readonly session = inject(StaffSession);

  /** API-A09. */
  integrationHealth(): Promise<IntegrationHealth> {
    return this.http.get<IntegrationHealth>('/admin/integration/health', {
      headers: this.session.authHeaders(),
    });
  }

  /** API-A10. `date` as YYYY-MM-DD. */
  kpiSummary(params: { date?: string; department?: string } = {}): Promise<KpiSummary> {
    return this.http.get<KpiSummary>('/admin/kpi/summary', {
      headers: this.session.authHeaders(),
      params,
    });
  }

  // ---- numbering and queue configuration (reads: ADMIN or MANAGEMENT; changes: ADMIN) ----

  /** API-A16: everything the settings screen needs in one read. */
  config(): Promise<ConfigSnapshot> {
    return this.http.get<ConfigSnapshot>('/admin/config', { headers: this.session.authHeaders() });
  }

  /** API-A01 (numbering part). */
  updateFacility(body: Partial<Pick<FacilityNumbering, 'default_location' | 'ticket_scope'>>): Promise<FacilityNumbering> {
    return this.http.put<FacilityNumbering>('/admin/facility', body, { headers: this.session.authHeaders() });
  }

  /** API-A16. Creates the location when the code is new. */
  putLocation(code: string, body: Omit<IssuingLocationConfig, 'code'>): Promise<IssuingLocationConfig> {
    return this.http.put<IssuingLocationConfig>(`/admin/issuing-locations/${encodeURIComponent(code)}`, body, { headers: this.session.authHeaders() });
  }

  /** API-A17. Creates the series when the code is new; issued tickets keep their series. */
  putSeries(code: string, body: Omit<TicketSeriesConfig, 'code' | 'service_points'>): Promise<TicketSeriesConfig> {
    return this.http.put<TicketSeriesConfig>(`/admin/ticket-series/${encodeURIComponent(code)}`, body, { headers: this.session.authHeaders() });
  }

  /** API-A18. */
  createSeriesRule(body: Omit<TicketSeriesRuleConfig, 'id'>): Promise<TicketSeriesRuleConfig> {
    return this.http.post<TicketSeriesRuleConfig>('/admin/ticket-series-rules', body, { headers: this.session.authHeaders() });
  }

  updateSeriesRule(id: string, body: Omit<TicketSeriesRuleConfig, 'id'>): Promise<TicketSeriesRuleConfig> {
    return this.http.put<TicketSeriesRuleConfig>(`/admin/ticket-series-rules/${id}`, body, { headers: this.session.authHeaders() });
  }

  deleteSeriesRule(id: string): Promise<void> {
    return this.http.delete<void>(`/admin/ticket-series-rules/${id}`, { headers: this.session.authHeaders() });
  }

  /** API-A04. Creates the category when the code is new. */
  putCategory(code: string, body: Omit<PriorityCategoryConfig, 'code'>): Promise<PriorityCategoryConfig> {
    return this.http.put<PriorityCategoryConfig>(`/admin/priority-categories/${encodeURIComponent(code)}`, body, { headers: this.session.authHeaders() });
  }

  /** API-A02: label, open/closed, implicit serve-start and the series a counter calls (empty = any). */
  putServicePoint(stationId: string, servicePointId: string,
                  body: Partial<Pick<ServicePointConfig, 'label' | 'status' | 'series' | 'implicit_serve_start'>>): Promise<ServicePointConfig> {
    return this.http.put<ServicePointConfig>(`/admin/stations/${encodeURIComponent(stationId)}/service-points/${encodeURIComponent(servicePointId)}`, body,
      { headers: this.session.authHeaders() });
  }

  /** API-A20: station settings: arrival required, waiting capacity and the queue rules (auto no-show, late arrival). */
  putStation(stationId: string, body: StationSettingsRequest): Promise<StationConfig> {
    return this.http.put<StationConfig>(`/admin/stations/${encodeURIComponent(stationId)}`, body, { headers: this.session.authHeaders() });
  }

  /** API-A03: switch a journey rule on or off (e.g. FIRST = registration counter first), priority, config. */
  putRule(id: string, body: Partial<Pick<JourneyRuleConfig, 'active' | 'priority' | 'config' | 'note'>>): Promise<JourneyRuleConfig> {
    return this.http.put<JourneyRuleConfig>(`/admin/rules/${id}`, body, { headers: this.session.authHeaders() });
  }

  /** API-A19: which series a patient or a category + department would get. */
  previewSeries(body: SeriesPreviewRequest): Promise<SeriesPreview> {
    return this.http.post<SeriesPreview>('/admin/ticket-series/preview', body, { headers: this.session.authHeaders() });
  }

  /** API-I01. Unauthenticated liveness. */
  liveness(): Promise<{ status?: string }> {
    return this.http.get<{ status?: string }>('/integration/health');
  }
}
