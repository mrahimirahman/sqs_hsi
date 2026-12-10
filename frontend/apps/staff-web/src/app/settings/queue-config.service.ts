import { inject, Injectable, signal } from '@angular/core';
import { AdminApi, ConfigSnapshot } from '@hqs/api';

/**
 * The runtime queue configuration (API-A16) shared by the settings page and the call panel's
 * "series only" chip. Reads need ADMIN or MANAGEMENT; callers check the role first.
 */
@Injectable({ providedIn: 'root' })
export class QueueConfig {
  private readonly api = inject(AdminApi);
  private pending: Promise<ConfigSnapshot> | null = null;

  readonly snapshot = signal<ConfigSnapshot | null>(null);

  /** Fetch again (after a save). Rejects with the ApiError on failure. */
  async load(): Promise<ConfigSnapshot> {
    const request = this.api.config();
    this.pending = request;
    try {
      const snapshot = await request;
      this.snapshot.set(snapshot);
      return snapshot;
    } finally {
      if (this.pending === request) this.pending = null;
    }
  }

  /** Fetch once; failures are swallowed (the chip simply stays hidden). */
  async ensure(): Promise<void> {
    if (this.snapshot() || this.pending) return;
    try {
      await this.load();
    } catch {
      // no access or backend down: nothing to show
    }
  }

  /** Series a service point calls; empty = any series. */
  servicePointSeries(stationId: string, servicePointId: string): string[] {
    const station = this.snapshot()?.stations.find((s) => s.id === stationId);
    return station?.service_points.find((sp) => sp.id === servicePointId)?.series ?? [];
  }
}
