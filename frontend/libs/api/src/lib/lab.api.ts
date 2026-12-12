import { inject, Injectable } from '@angular/core';
import { ApiHttp, idempotencyKey } from './http';
import { JourneyStepView, PatientRef, QueueEntryView } from './models';
import { StaffSession } from './staff.api';

/** A patient's lab orders today (V16): test names only, never results. */
export interface LabInfo {
  tests: string[];
  fasting: boolean;
  priority: 'ROUTINE' | 'URGENT' | string;
  wait_for_result: boolean;
  placement?: 'BEFORE_CLINIC' | 'AFTER_CLINIC' | null;
  collected_at?: string | null;
  result_ready_at?: string | null;
  /** Fasting and before FASTING_PRIORITY_UNTIL: weighted like a priority category. */
  fasting_priority?: boolean;
}

export interface LabEntry {
  entry: QueueEntryView;
  lab: LabInfo;
}

export interface LabCard {
  visit_id?: string | null;
  ticket?: string | null;
  patient?: PatientRef | null;
  lab: LabInfo;
}

/** API-S27: Menunggu / Dipanggil / Diambil / Keputusan sedia. */
export interface LabBoard {
  station: { id: string; name?: string; type?: string; status?: string };
  counts: { waiting: number; called: number; collected: number; result_ready: number };
  waiting: LabEntry[];
  called: LabEntry[];
  missed: LabEntry[];
  collected: LabCard[];
  result_ready: LabCard[];
  fasting_priority_until?: string;
  updated_at?: string;
}

/** API-S28 response. */
export interface LabCollectedResponse {
  entry: QueueEntryView;
  lab: LabInfo;
  next_step?: JourneyStepView | null;
}

/** EV-19 on the lab station's staff stream. */
export interface LabStageEvent {
  station_id: string;
  stage: 'COLLECTED' | 'RESULT_READY' | string;
  ticket?: string;
  at?: string;
}

/** Lab console endpoints (API-S27, API-S28); calling uses `StaffApi` like every station. */
@Injectable({ providedIn: 'root' })
export class LabApi {
  private readonly http = inject(ApiHttp);
  private readonly session = inject(StaffSession);

  /** API-S27. */
  board(stationId: string): Promise<LabBoard> {
    return this.http.get<LabBoard>(`/staff/lab/stations/${encodeURIComponent(stationId)}/board`, {
      headers: this.session.authHeaders(),
    });
  }

  /** API-S28: "Sampel diambil" completes the lab entry. */
  collected(entryId: string): Promise<LabCollectedResponse> {
    return this.http.post<LabCollectedResponse>(
      `/staff/lab/entries/${encodeURIComponent(entryId)}/collected`,
      {},
      { headers: { ...this.session.authHeaders(), 'Idempotency-Key': idempotencyKey() } },
    );
  }
}
