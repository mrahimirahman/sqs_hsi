import { computed, inject, Injectable, signal } from '@angular/core';
import { StaffIdentity, StaffRole, StaffSession } from '@hqs/api';
import { environment } from '../../environments/environment';

const CONTEXT_KEY = 'hqs.staff.context';

/** What the HIS session would carry (`uid_userid`, `sessionLocation`) and the dev-login choices. */
export interface StaffContextState {
  actingUser: string;
  actingLocation: string;
  stationIds: string[];
  roles: StaffRole[];
}

const EMPTY: StaffContextState = { actingUser: '', actingLocation: '', stationIds: [], roles: [] };

/**
 * The staff user's working context next to the JWT held by `StaffSession` (libs/api): acting user
 * and location for the `X-Acting-*` headers, the stations of the token and the identity returned
 * by `GET /staff/me`. Persisted in sessionStorage like the token.
 */
@Injectable({ providedIn: 'root' })
export class StaffContext {
  private readonly session = inject(StaffSession);
  private readonly state = signal<StaffContextState>(readStored());

  readonly identity = signal<StaffIdentity | null>(null);

  readonly isLoggedIn = this.session.isLoggedIn;
  readonly actingUser = computed(() => this.state().actingUser);
  readonly actingLocation = computed(() => this.state().actingLocation);
  readonly stationIds = computed(() => this.state().stationIds);
  readonly roles = computed(() => this.state().roles);
  readonly isAdmin = computed(() => this.roles().includes('ADMIN'));
  /** Queue settings: ADMIN changes them, MANAGEMENT may read them (API-A16). */
  readonly canReadConfig = computed(() => this.isAdmin() || this.roles().includes('MANAGEMENT'));
  readonly hasPharmacy = computed(
    () => this.roles().includes('PHARMACY') || this.isAdmin() || this.roles().length === 0,
  );
  /** The lab console (`/lab`): role LAB, a lab station in the token, ADMIN, or a session without roles. */
  readonly hasLab = computed(
    () =>
      this.roles().includes('LAB') ||
      this.stationIds().includes(environment.labStation) ||
      this.isAdmin() ||
      this.roles().length === 0,
  );

  /** Station the call panel opens by default: first station of the token, else the seed clinic. */
  readonly defaultStation = computed(() => {
    const ids = this.stationIds();
    const own = ids.find((id) => id !== environment.pharmacyStation) ?? ids[0];
    return own ?? environment.login.stationIds.split(',')[0].trim();
  });

  /** Service point the call panel opens by default: the acting location, else the station's first. */
  readonly defaultServicePoint = computed(() => {
    const location = this.actingLocation();
    if (location) return location;
    return environment.servicePoints[this.defaultStation()]?.[0] ?? environment.login.location;
  });

  /** Display name for the top bar: the identity's user id, else the acting user. */
  readonly displayName = computed(
    () => this.identity()?.user_id || this.actingUser() || '',
  );

  set(state: StaffContextState): void {
    this.state.set(state);
    persist(state);
  }

  /** The call panel operates one room/counter at a time; commands carry it as `X-Acting-Location`. */
  setLocation(servicePointId: string): void {
    if (!servicePointId || servicePointId === this.state().actingLocation) return;
    this.set({ ...this.state(), actingLocation: servicePointId });
  }

  /** May this user open a given station? ADMIN or an empty `station_ids` claim means any station. */
  mayOperate(stationId: string): boolean {
    const ids = this.stationIds();
    return this.isAdmin() || ids.length === 0 || ids.includes(stationId);
  }

  /** Stations offered by the switcher: the token's stations plus the one currently open. */
  knownStations(current?: string): string[] {
    const ids = new Set<string>(this.stationIds());
    if (this.isAdmin() || ids.size === 0) {
      for (const id of Object.keys(environment.servicePoints)) ids.add(id);
    }
    if (current) ids.add(current);
    return [...ids];
  }

  /** `X-Acting-User` / `X-Acting-Location` as the HIS would send them. */
  actingHeaders(): Record<string, string> {
    const headers: Record<string, string> = {};
    const { actingUser, actingLocation } = this.state();
    if (actingUser) headers['X-Acting-User'] = actingUser;
    if (actingLocation) headers['X-Acting-Location'] = actingLocation;
    return headers;
  }

  /** Headers for the fetch-based staff stream (re-evaluated on every reconnect). */
  streamHeaders(): Record<string, string> {
    return { ...this.session.authHeaders(), ...this.actingHeaders() };
  }

  logout(): void {
    this.session.clear();
    this.identity.set(null);
    this.state.set({ ...EMPTY, actingUser: this.state().actingUser });
    try {
      sessionStorage.removeItem(CONTEXT_KEY);
    } catch {
      // ignore
    }
  }
}

function persist(state: StaffContextState): void {
  try {
    sessionStorage.setItem(CONTEXT_KEY, JSON.stringify(state));
  } catch {
    // storage unavailable; the in-memory signal still carries the context
  }
}

function readStored(): StaffContextState {
  try {
    const raw = sessionStorage.getItem(CONTEXT_KEY);
    if (!raw) return EMPTY;
    const parsed = JSON.parse(raw) as Partial<StaffContextState>;
    return {
      actingUser: parsed.actingUser ?? '',
      actingLocation: parsed.actingLocation ?? '',
      stationIds: Array.isArray(parsed.stationIds) ? parsed.stationIds : [],
      roles: Array.isArray(parsed.roles) ? parsed.roles : [],
    };
  } catch {
    return EMPTY;
  }
}
