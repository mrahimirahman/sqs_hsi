/**
 * Types of the QMS REST API (backend/qms-api/src/main/resources/openapi.yaml, base path /api/v1).
 * All JSON is snake_case; optional fields are omitted by the server when null.
 */

export type Language = 'ms' | 'en';

export type StationType =
  | 'LAB'
  | 'CLINIC'
  | 'BILLING'
  | 'PHARMACY'
  | 'REGISTRATION';

export interface StationRef {
  id: string;
  name: string;
  type?: StationType | null;
  /** English name, sent alongside `name` so a client can follow its own language. */
  name_en?: string | null;
}

/** A station's name in the client's language: `name_en` when English is chosen and known, else `name`. */
export function stationName(station: StationRef | null | undefined, lang: string): string {
  if (!station) return '';
  return (lang === 'en' && station.name_en) || station.name || '';
}

export interface ServicePointRef {
  id?: string;
  label?: string;
}

export type JourneyStepStatus =
  | 'PLANNED'
  | 'READY'
  | 'ACTIVE'
  | 'DONE'
  | 'SKIPPED'
  | 'CANCELLED';

/** Hints the backend attaches to journey steps. */
export type JourneyHint = 'go_now' | 'next' | 'after_doctor';

export interface JourneyStepView {
  seq: number;
  station: StationRef;
  status: JourneyStepStatus;
  hint?: JourneyHint | string | null;
  appointment_at?: string | null;
  started_at?: string | null;
  ended_at?: string | null;
  /** Arrival recorded at the station from the counter scan (REQ-43). */
  arrived_at?: string | null;
}

export type VisitStatus =
  | 'PLANNED'
  | 'CHECKED_IN'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'ABANDONED'
  | 'CANCELLED';

export type QueueEntryStatus =
  | 'WAITING'
  | 'CALLED'
  | 'SKIPPED'
  | 'NO_SHOW'
  | 'SERVING'
  | 'DONE'
  | 'TRANSFERRED'
  | 'CANCELLED';

export type PharmacyStage = 'SCREENING' | 'PREPARATION' | 'READY' | 'DISPENSED';

export interface TrackerPosition {
  station?: StationRef;
  entry_status?: QueueEntryStatus | string;
  position?: number | null;
  ahead?: number | null;
  estimate_min?: number | null;
  /** Predicted wait median..P80 in minutes (spec/02 §7.1): shown as "~15–25 min". */
  estimate_range?: EstimateRange | null;
  estimate_source?: EstimateSource | null;
  estimate_confidence?: EstimateConfidence | null;
  now_calling?: string | null;
  service_point?: string | null;
  held?: boolean;
  pharmacy_stage?: PharmacyStage | string | null;
  /** Late arrival at this station (spec/02 §6): shown as "Lewat". */
  late?: boolean;
}

export interface EstimateRange {
  low: number;
  high: number;
}

/** live = today's service times only, history = nothing served today yet, blend = both. */
export type EstimateSource = 'live' | 'history' | 'blend';
export type EstimateConfidence = 'low' | 'medium' | 'high';

/** Expected wait for someone `ahead` places back; the call panel shows it for the last person in the queue. */
export interface ExpectedWait {
  ahead: number;
  estimate_min: number;
  range?: EstimateRange | null;
  source?: EstimateSource;
  confidence?: EstimateConfidence;
  active_points?: number;
}

export interface VisitSummary {
  total_min?: number | null;
  completed_at?: string | null;
}

export interface PatientRef {
  name?: string | null;
  masked_name?: string | null;
  age?: number | null;
  sex?: string | null;
  mrn?: string | null;
}

/** The tracker's lab status (API-P03 `lab`, V16). */
export interface TrackerLab {
  stage: 'PLANNED' | 'WAITING' | 'CALLED' | 'COLLECTED' | 'RESULT_READY' | string;
  /** The clinic waits for the result (MSG-09). */
  awaiting_result?: boolean;
  fasting?: boolean;
  service_point?: string | null;
  next_station?: { id: string; name: string; type?: string | null } | null;
}

export interface VisitView {
  visit_id: string;
  ticket: string;
  status: VisitStatus;
  current?: TrackerPosition | null;
  journey: JourneyStepView[];
  presence?: 'PHYSICAL' | 'VIRTUAL';
  summary?: VisitSummary | null;
  patient?: PatientRef | null;
  /** `companion` when read with a companion link (API-P19): read-only, masked name only. */
  role?: 'patient' | 'companion';
  /** The lab step for the tracker (V16): Sila ke Makmal darah / sampel diambil / tunggu keputusan. */
  lab?: TrackerLab | null;
  /** REQ-62: the family group this visit belongs to (tickets and statuses; the members' tokens come from API-P20). */
  group?: VisitGroup | null;
}

/** REQ-62: one member of a family group. `tracker_token` is present only on API-P20. */
export interface VisitGroupMember {
  visit_id: string;
  ticket: string;
  status: VisitStatus;
  tracker_token?: string | null;
  current: boolean;
}

/** REQ-62: visits registered together by one guardian; adjacent in the queue, called into the same room one after the other. */
export interface VisitGroup {
  group_id: string;
  size: number;
  max: number;
  members: VisitGroupMember[];
}

/** API-P19 POST: the share URL is returned once; only its hash is stored. */
export interface CompanionCreated {
  companion_id: string;
  share_url: string;
  created_at?: string;
  expires_at: string;
  companion_max?: number;
}

export interface CompanionLink {
  companion_id: string;
  created_at?: string;
  expires_at?: string;
  revoked_at?: string | null;
  active: boolean;
  push_subscribed?: boolean;
}

/** API-P19 GET: the visit's companion links, oldest first. */
export interface CompanionList {
  companion_max: number;
  active: number;
  items: CompanionLink[];
}

// Kiosk

/** HIS flags and derived categories; configurable per facility (API-A04), so any string is possible. */
export type PriorityFlag = 'ELDERLY' | 'OKU' | 'PREGNANT' | 'PENSIONER' | 'BLOOD_DONOR' | (string & {});

export interface IdentifyRequest {
  mrn?: string;
  qr_payload?: string;
  mykad?: { ic?: string; name?: string };
}

export interface AppointmentView {
  his_appt_id?: string;
  station?: StationRef;
  scheduled_at?: string;
  status?: string;
}

export interface IdentifyResponse {
  identify_ref: string;
  patient: PatientRef;
  appointments_today: AppointmentView[];
  eligible: boolean;
  opens_at?: string | null;
  already_checked_in?: boolean;
  priority_flags?: PriorityFlag[];
  /** Category the check-in will derive (docs/spec/02 §8.5). */
  priority_category?: QueueCategory;
  /** Series the patient would get at this kiosk's location, e.g. B · Pangkal 2 · Kaunter 5–7. */
  series?: SeriesRef | null;
  /** Set when the department does not take a number here (EC-24); no check-in is possible at this kiosk. */
  redirect?: RedirectRef | null;
  /** Categories the patient may declare, e.g. BLOOD_DONOR (verified at the counter). */
  declarable_categories?: CategoryRef[];
  /** Self-check-in with payment is on at this kiosk's location (docs/spec/13): check-in goes through API-D10. */
  self_payment?: boolean;
}

/** A ticket series as printed on the slip (REQ-38). */
export interface SeriesRef {
  code: string;
  name_ms?: string;
  name_en?: string;
  counters_ms?: string | null;
  counters_en?: string | null;
}

export interface RedirectRef {
  message_ms?: string;
  message_en?: string;
}

export interface CategoryRef {
  code: string;
  label_ms?: string;
  label_en?: string;
  requires_proof?: boolean;
}

export interface KioskCheckInRequest {
  identify_ref: string;
  language?: Language;
  print?: boolean;
  declared_categories?: string[];
  /** REQ-62: the first family member's tracker token; this visit joins their group. */
  group_token?: string;
}

/** API-D10..D12 (docs/spec/13 §6). */
export type PaymentState =
  | 'CREATED'
  | 'NOT_REQUIRED'
  | 'PENDING'
  | 'PAID'
  | 'RECORDED'
  | 'RECORD_FAILED'
  | 'FAILED'
  | 'CANCELLED'
  | 'EXPIRED';

export interface PaymentView {
  intent_id: string;
  state: PaymentState;
  amount: number;
  currency: string;
  exempt: boolean;
  pay_url?: string | null;
  /** What the kiosk shows as DuitNow QR. */
  qr_payload?: string | null;
  expires_at?: string | null;
  paid_at?: string | null;
  /** Official HIS receipt once recorded. */
  receipt_no?: string | null;
  payment_category?: string | null;
}

export interface SelfCheckInRequest {
  identify_ref: string;
  language?: Language;
  declared_categories?: string[];
  /** REQ-62: the first family member's tracker token; this visit joins their group. */
  group_token?: string;
}

/** 201: the ticket block is filled; 202: only `payment` while the patient pays. */
export interface SelfCheckInResponse {
  payment: PaymentView;
  visit_id?: string | null;
  ticket?: string | null;
  journey?: JourneyStepView[] | null;
  tracker_token?: string | null;
  tracker_url?: string | null;
  issued_at?: string | null;
  series?: SeriesRef | null;
  priority_category?: QueueCategory | null;
  /** REQ-62: present once the visit belongs to a family group. */
  group?: VisitGroup | null;
}

/** API-P01 (SCR-10): the poster QR's location and code plus the MRN or IC the patient typed. */
export interface LookupRequest {
  location_code: string;
  poster_code: string;
  mrn?: string;
  ic?: string;
  language?: Language;
}

export interface LocationRef {
  code: string;
  name_ms?: string;
  name_en?: string;
  /** The fee is collected at check-in here (docs/spec/13): API-P15 answers 202 and a pay_url. */
  self_payment: boolean;
}

export interface LookupResponse {
  /** Same-day appointment token (pa_) for API-P15; null when already checked in. */
  lookup_token?: string | null;
  patient: PatientRef;
  appointments_today: AppointmentView[];
  eligible: boolean;
  opens_at?: string | null;
  already_checked_in: boolean;
  /** Set when already checked in today: open the tracker instead. */
  tracker_token?: string | null;
  priority_category?: QueueCategory;
  series?: SeriesRef | null;
  redirect?: RedirectRef | null;
  declarable_categories?: CategoryRef[];
  location: LocationRef;
}

/** API-P15. */
export interface PhoneSelfCheckInRequest {
  lookup_token: string;
  location_code: string;
  poster_code: string;
  language?: Language;
  declared_categories?: string[];
  /** REQ-62: the first family member's tracker token ("Tambah ahli keluarga" from the tracker). */
  group_token?: string;
}

/** API-P07: what the tracker needs before subscribing. */
export interface PushConfig {
  enabled: boolean;
  vapid_public_key: string;
}

export interface PushSubscriptionRequest {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  language?: Language;
}

/** API-D09. */
export interface HeartbeatRequest {
  version?: string;
  online_since?: string;
  errors?: string[];
}

/** API-A06. */
export interface DeviceView {
  id: string;
  kind: 'KIOSK' | 'TV' | 'DOOR' | 'EDGE';
  label: string;
  station_ids: string[];
  service_point_id?: string | null;
  location_code?: string | null;
  allowed_ip?: string | null;
  status: 'ACTIVE' | 'DISABLED';
  online: boolean;
  last_seen_at?: string | null;
  heartbeat_at?: string | null;
  online_since?: string | null;
  version?: string | null;
  last_errors?: string | null;
}

export interface PublicCheckInRequest {
  token?: string;
  qr_payload?: string;
  presence?: 'PHYSICAL' | 'VIRTUAL';
  language?: Language;
}

export interface PrintPayload {
  ticket?: string;
  qr?: string;
  issued_at?: string;
  journey?: JourneyStepView[];
}

export interface CheckInResponse {
  visit_id: string;
  ticket: string;
  journey: JourneyStepView[];
  tracker_token: string;
  tracker_url?: string;
  print_payload?: PrintPayload | null;
  series?: SeriesRef | null;
  priority_category?: QueueCategory;
  /** REQ-62: present once the visit belongs to a family group. */
  group?: VisitGroup | null;
}

// Displays

export interface DisplayCall {
  ticket: string;
  station_id?: string;
  station_name?: Record<string, string>;
  service_point_label: string;
  priority?: boolean;
  at?: string;
  /** Ticket series and its BM/EN name and counters, e.g. C · Pangkal 3 · Kaunter 8–10 (REQ-38). */
  series?: string | null;
  series_name?: Record<string, string> | null;
  counters?: Record<string, string> | null;
}

export interface DisplaySnapshot {
  now_calling?: DisplayCall[];
  recent?: DisplayCall[];
  stations?: StationRef[];
  updated_at?: string;
}

export interface DoorSnapshot {
  service_point?: ServicePointRef;
  station?: StationRef;
  current?: string | null;
  next?: string[];
  /** Room on break ("Rehat", API-S23): the door shows no number while it is. */
  paused?: boolean;
  paused_at?: string | null;
  pause_reason?: string | null;
  updated_at?: string;
}

/** EV-15 `service_point.paused` / EV-16 `service_point.resumed` payload (staff stream and door). */
export interface ServicePointPauseEvent {
  station_id?: string;
  service_point?: ServicePointRef;
  paused?: boolean;
  paused_at?: string | null;
  reason?: string | null;
  at?: string;
}

// Staff

export type StaffRole = 'COUNTER' | 'CLINIC' | 'PHARMACY' | 'LAB' | 'ADMIN' | 'MANAGEMENT';

export interface DevLoginRequest {
  username: string;
  roles?: StaffRole[];
  station_ids?: string[];
}

export interface TokenResponse {
  access_token: string;
  token_type?: string;
  expires_at: string;
}

export interface StaffIdentity {
  user_id?: string;
  roles?: string[];
  station_ids?: string[];
  facility?: string;
  acting_user?: string;
  acting_location?: string;
}

export type QueueCategory = 'STANDARD' | 'ELDERLY' | 'OKU' | 'PREGNANT' | 'PENSIONER' | 'BLOOD_DONOR' | 'URGENT' | (string & {});

export interface QueueEntryView {
  entry_id: string;
  ticket: string;
  /** Ticket series code (A, B, C …); counters with series call only theirs. */
  series?: string;
  status: QueueEntryStatus;
  eligible: boolean;
  reason?: string | null;
  category?: QueueCategory;
  urgent?: boolean;
  call_count?: number;
  waiting_min?: number | null;
  joined_at?: string;
  appointment_at?: string | null;
  pharmacy_stage?: PharmacyStage | null;
  patient?: PatientRef;
  service_point?: ServicePointRef | null;
  journey?: JourneyStepView[];
  called_at?: string | null;
  visit_id?: string;
  /** First seen at this station: counter scan, or implied by serving (REQ-43). */
  arrived_at?: string | null;
  /** Late arrival rule (spec/02 §6): standard weight, joins at check-in; shown as "Lewat". */
  late?: boolean;
  late_min?: number | null;
  /** Times the automatic no-show rule put the entry back at the end of the waiting list. */
  requeue_count?: number;
  /** REQ-62: members in the family group, when more than one. */
  group_size?: number | null;
}

export interface StationQueueView {
  station: {
    id?: string;
    name?: string;
    type?: string;
    status?: string;
    occupancy?: number;
    virtual_hold?: boolean;
    /** Expected wait of the last person in the queue (absent when nobody is eligible). */
    expected_wait?: ExpectedWait | null;
  };
  counts: {
    waiting?: number;
    called?: number;
    done?: number;
    no_show?: number;
    priority?: number;
  };
  entries: QueueEntryView[];
  now_calling?: QueueEntryView[];
  updated_at?: string;
}

export interface EntryResponse {
  entry: QueueEntryView;
  next_step?: JourneyStepView | null;
}

/** A room or counter with its break state (API-S23..S25). */
export interface ServicePointState {
  id: string;
  label?: string;
  station_id?: string;
  status?: 'OPEN' | 'CLOSED' | (string & {});
  paused: boolean;
  paused_at?: string | null;
  paused_by?: string | null;
  pause_reason?: string | null;
}

export interface ServicePointStateResponse {
  service_point: ServicePointState;
}

/** API-S25: who call-next would pick now (`next` null when nobody is eligible). */
export interface NextPreview {
  service_point: ServicePointState;
  next?: QueueEntryView | null;
  at?: string;
}

/** API-S22: the arrival recorded from a counter scan; `first_arrival` is false when it had been recorded before. */
export interface ArrivalResponse {
  entry: QueueEntryView;
  first_arrival: boolean;
  arrived_at?: string | null;
  position?: { position?: number | null; ahead?: number | null; estimate_min?: number | null; held?: boolean } | null;
}

// Admin

export interface IntegrationHealth {
  status?: 'CONNECTED' | 'DISCONNECTED' | 'UNKNOWN';
  last_message_at?: string;
  messages_today?: Record<string, number>;
  dead_letter?: number;
}

export interface KpiSummary {
  date?: string;
  checked_in?: number;
  in_hospital?: number;
  done?: number;
  no_show_rate?: number;
  door_to_doctor_median_min?: number;
  pharmacy_tat_median_min?: number;
  satisfaction?: number;
  notifications?: {
    push_share?: number;
    sms_share?: number;
    failed_share?: number;
  };
  stations?: {
    station?: StationRef;
    waiting?: number;
    median_min?: number;
    p90_min?: number;
    status?: 'NORMAL' | 'NEAR_TARGET' | 'OVER_TARGET';
  }[];
}

// SSE payloads (event name -> data). The envelope is handled by @hqs/sse.

export interface TrackerPositionEvent {
  station?: { id: string; name: string; name_en?: string | null };
  entry_status?: QueueEntryStatus | string;
  ahead?: number | null;
  estimate_min?: number | null;
  estimate_range?: EstimateRange | null;
  estimate_source?: EstimateSource | null;
  estimate_confidence?: EstimateConfidence | null;
  now_calling?: string | null;
  held?: boolean;
  pharmacy_stage?: PharmacyStage | string | null;
  late?: boolean;
  /** Sent with `entry_status: DONE` after the lab sample (V16): the tracker reloads its snapshot. */
  lab_stage?: string | null;
}

export interface TrackerCalledEvent {
  ticket: string;
  service_point_label: string;
  station_name: Record<string, string>;
}

export interface TrackerDoneEvent {
  visit_id?: string;
  ticket?: string;
  completed_at?: string;
  total_min?: number;
  summary?: { station: string; start?: string; end?: string }[];
}

export interface HeartbeatEvent {
  at: string;
}

export interface DisplayAnnounceEvent {
  ticket: string;
  service_point_label: string;
  station_id?: string;
  station_name?: Record<string, string>;
  priority?: boolean;
  clip_ids?: string[];
}

export interface EntryEvent {
  entry_id: string;
  ticket: string;
  station_id: string;
  status: QueueEntryStatus | string;
  call_count?: number;
  at: string;
  service_point?: { id: string; label: string };
}

export interface QueueUpdatedEvent {
  station_id: string;
  waiting?: number;
  at: string;
}

// Numbering and queue configuration (API-A01..A04, API-A16..A19, REQ-38)

export type SeriesOrdering = 'WEIGHTED' | 'FIFO';
export type SeriesRuleKind = 'CATEGORY' | 'DEPARTMENT' | 'REDIRECT' | 'DEFAULT';

export interface FacilityNumbering {
  code: string;
  name?: string;
  ticket_scope: 'FACILITY' | 'STATION';
  default_location?: string | null;
}

export interface IssuingLocationConfig {
  code: string;
  name_bm: string;
  name_en: string;
  own_numbering: boolean;
  active: boolean;
  /** Kiosks and phones at this location open the encounter and pay through iPayment (docs/spec/13 §4). */
  self_payment_enabled?: boolean;
}

export interface TicketSeriesConfig {
  code: string;
  location_code: string;
  name_bm: string;
  name_en: string;
  counters_bm?: string | null;
  counters_en?: string | null;
  digits: number;
  ordering: SeriesOrdering;
  active: boolean;
  sort_order: number;
  /** Read-only: service points that call this series. */
  service_points?: string[];
}

export interface TicketSeriesRuleConfig {
  id?: string;
  location_code: string;
  kind: SeriesRuleKind;
  series_code?: string | null;
  values: string[];
  rank: number;
  message_bm?: string | null;
  message_en?: string | null;
  active: boolean;
  note?: string | null;
}

export interface PriorityCategoryConfig {
  code: string;
  weight: number;
  source?: string;
  min_age?: number | null;
  citizen_only: boolean;
  his_flag?: string | null;
  declarable: boolean;
  requires_proof: boolean;
  rank: number;
  label_bm?: string | null;
  label_en?: string | null;
  active: boolean;
}

export interface ServicePointConfig {
  id: string;
  label: string;
  kind: string;
  status: 'OPEN' | 'CLOSED';
  /** Empty = calls any series. */
  series: string[];
  implicit_serve_start: boolean;
  sort_order: number;
}

export interface StationConfig {
  id: string;
  name_bm: string;
  name_en: string;
  type: string;
  his_code?: string | null;
  department?: string | null;
  location_code?: string | null;
  status: string;
  service_points: ServicePointConfig[];
  arrival_required?: boolean;
  /** Queue rules (API-A20, spec/02 §6), off by default. */
  auto_no_show_enabled?: boolean;
  /** Calls before the automatic rule acts; null = MAX_CALLS. */
  auto_no_show_after_calls?: number | null;
  auto_requeue_once?: boolean;
  /** Minutes after the appointment beyond which a check-in is late; null = rule off. */
  late_arrival_min?: number | null;
  /** Facility constants, read-only: MAX_CALLS and CALL_TIMEOUT_MIN. */
  max_calls?: number;
  call_timeout_min?: number;
}

/** API-A20 body: absent fields stay as they are; 0 resets the two numbers (MAX_CALLS / rule off). */
export interface StationSettingsRequest {
  arrival_required?: boolean;
  waiting_capacity?: number;
  auto_no_show_enabled?: boolean;
  auto_no_show_after_calls?: number;
  auto_requeue_once?: boolean;
  late_arrival_min?: number;
}

export interface JourneyRuleConfig {
  id: string;
  type: 'DEPENDENCY' | 'LAST' | 'CONDITIONAL' | 'LOAD_BALANCE' | 'VIRTUAL_QUEUE' | 'FIRST' | (string & {});
  config: Record<string, unknown>;
  priority: number;
  active: boolean;
  note?: string | null;
}

export interface ConfigSnapshot {
  facility: FacilityNumbering;
  locations: IssuingLocationConfig[];
  series: TicketSeriesConfig[];
  series_rules: TicketSeriesRuleConfig[];
  priority_categories: PriorityCategoryConfig[];
  stations: StationConfig[];
  rules: JourneyRuleConfig[];
}

export interface SeriesPreviewRequest {
  location_code?: string;
  mrn?: string;
  category?: string;
  department?: string;
  declared_categories?: string[];
}

export interface SeriesPreview {
  location_code?: string | null;
  category?: string;
  series?: SeriesRef | null;
  redirect?: RedirectRef | null;
  rule?: { id: string; kind: SeriesRuleKind; rank: number; note?: string | null } | null;
}
