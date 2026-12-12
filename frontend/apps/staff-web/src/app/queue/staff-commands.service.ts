import { inject, Injectable, signal } from '@angular/core';
import { ApiError, EntryResponse, PharmacyStage, QueueEntryView, ServicePointState, StaffApi } from '@hqs/api';
import { I18nService } from '@hqs/i18n';
import { ToastService } from '@hqs/ui';
import { environment } from '../../environments/environment';
import { servicePointLabel } from './labels';
import { problemMessage } from './problem-message';

export type NextStage = Extract<PharmacyStage, 'SCREENING' | 'PREPARATION' | 'READY'>;

/**
 * The staff commands (API-S03..S08, S17) with the user feedback around them: one in flight at a
 * time, a toast on success and a readable toast for RFC 9457 problems. Resolves `undefined` when
 * the command failed (the toast has been shown) so callers only handle the happy path.
 */
@Injectable({ providedIn: 'root' })
export class StaffCommands {
  private readonly api = inject(StaffApi);
  private readonly toast = inject(ToastService);
  private readonly t = inject(I18nService).t;

  readonly busy = signal(false);

  /** API-S03. `null` when nobody is eligible (HTTP 204): the empty toast is shown. */
  async callNext(servicePointId: string): Promise<EntryResponse | null | undefined> {
    const res = await this.run(() => this.api.callNext(servicePointId));
    if (res === undefined) return undefined;
    if (res === null) {
      this.toast.show(this.t('staff.call.empty_toast'));
      return null;
    }
    this.toast.show(
      this.t('staff.call.called_toast', {
        ticket: res.entry.ticket,
        sp: servicePointLabel(res.entry.service_point, servicePointId),
      }),
    );
    return res;
  }

  /** API-S23 / API-S24: put the room on break ("Rehat") or end it. Resolves the new state, `undefined` on failure. */
  async setPaused(servicePointId: string, paused: boolean): Promise<ServicePointState | undefined> {
    const res = await this.run(() => (paused ? this.api.pause(servicePointId) : this.api.resume(servicePointId)));
    if (!res) return undefined;
    const sp = servicePointLabel(res.service_point, servicePointId);
    this.toast.show(this.t(paused ? 'staff.call.paused_toast' : 'staff.call.resumed_toast', { sp }));
    return res.service_point;
  }

  async recall(entry: QueueEntryView): Promise<EntryResponse | undefined> {
    const res = await this.run(() => this.api.recall(entry.entry_id));
    if (res) {
      this.toast.show(
        this.t('staff.call.recalled_toast', {
          ticket: res.entry.ticket,
          n: res.entry.call_count ?? '',
          max: environment.maxCalls,
        }),
      );
    }
    return res;
  }

  async skip(entry: QueueEntryView): Promise<EntryResponse | undefined> {
    const res = await this.run(() => this.api.skip(entry.entry_id));
    if (res) this.toast.show(this.t('staff.call.skipped_toast', { ticket: res.entry.ticket }));
    return res;
  }

  async noShow(entry: QueueEntryView): Promise<EntryResponse | undefined> {
    const res = await this.run(() => this.api.noShow(entry.entry_id));
    if (res) this.toast.show(this.t('staff.call.no_show_toast', { ticket: res.entry.ticket }));
    return res;
  }

  async serveStart(entry: QueueEntryView): Promise<EntryResponse | undefined> {
    const res = await this.run(() => this.api.serveStart(entry.entry_id));
    if (res) this.toast.show(this.t('staff.call.serving_toast', { ticket: res.entry.ticket }));
    return res;
  }

  async serveComplete(entry: QueueEntryView): Promise<EntryResponse | undefined> {
    const res = await this.run(() => this.api.serveComplete(entry.entry_id));
    if (res) {
      const next = res.next_step?.station?.name;
      this.toast.show(
        next
          ? this.t('staff.call.done_next_toast', { ticket: res.entry.ticket, station: next })
          : this.t('staff.call.done_toast', { ticket: res.entry.ticket }),
      );
    }
    return res;
  }

  /** API-S17. */
  async pharmacyStage(entry: QueueEntryView, stage: NextStage): Promise<EntryResponse | undefined> {
    const res = await this.run(() => this.api.pharmacyStage(entry.entry_id, stage));
    if (res) {
      this.toast.show(
        this.t('staff.pharmacy.stage_toast', {
          ticket: res.entry.ticket,
          stage: this.t(`staff.stage.${stage}`),
        }),
      );
    }
    return res;
  }

  /** API-S21 (EC-23): no card shown at the counter → STANDARD; the ticket stays. */
  async removeCategory(entry: QueueEntryView): Promise<boolean> {
    if (!entry.visit_id) return false;
    const res = await this.run(() => this.api.changeCategory(entry.visit_id as string, 'STANDARD', 'NO_CARD'));
    if (res) this.toast.show(this.t('staff.call.category_removed_toast', { ticket: res.ticket }));
    return !!res;
  }

  private async run<T>(action: () => Promise<T>): Promise<T | undefined> {
    if (this.busy()) return undefined;
    this.busy.set(true);
    try {
      return await action();
    } catch (err) {
      this.toast.show(problemMessage(ApiError.from(err), this.t), 5000);
      return undefined;
    } finally {
      this.busy.set(false);
    }
  }
}
