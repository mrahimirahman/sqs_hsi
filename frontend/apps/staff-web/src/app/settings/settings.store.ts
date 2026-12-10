import { computed, inject, Injectable, signal } from '@angular/core';
import { ApiError } from '@hqs/api';
import { I18nService } from '@hqs/i18n';
import { ToastService } from '@hqs/ui';
import { StaffContext } from '../auth/staff-context.service';
import { QueueConfig } from './queue-config.service';

/**
 * Page-scoped state of `/settings`: the snapshot (shared with the call panel through
 * `QueueConfig`), one save in flight at a time, the last API problem and the read-only switch for
 * MANAGEMENT. Every successful save shows "Disimpan" and reloads the snapshot.
 */
@Injectable()
export class SettingsStore {
  private readonly config = inject(QueueConfig);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);
  private readonly context = inject(StaffContext);

  readonly snapshot = this.config.snapshot;
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  /** Changes need ADMIN (API-A16..A19); MANAGEMENT reads only. */
  readonly readOnly = computed(() => !this.context.isAdmin());

  readonly locations = computed(() => this.snapshot()?.locations ?? []);
  readonly series = computed(() => this.snapshot()?.series ?? []);
  readonly categories = computed(() =>
    [...(this.snapshot()?.priority_categories ?? [])].sort((a, b) => a.rank - b.rank),
  );

  async load(): Promise<void> {
    this.loading.set(true);
    try {
      await this.config.load();
    } catch (err) {
      this.error.set(problemDetail(err));
    } finally {
      this.loading.set(false);
    }
  }

  /** Run one change; on success toast + reload, on failure show the problem `detail`. */
  async save(action: () => Promise<unknown>): Promise<boolean> {
    if (this.busy() || this.readOnly()) return false;
    this.busy.set(true);
    this.error.set(null);
    try {
      await action();
    } catch (err) {
      this.error.set(problemDetail(err));
      return false;
    } finally {
      this.busy.set(false);
    }
    this.toast.show(this.i18n.t('staff.settings.saved'));
    await this.load();
    return true;
  }

  /** Client-side validation message in the same place as API problems. */
  fail(message: string): void {
    this.error.set(message);
  }

  /** BM or EN name for the current language, falling back to the other one. */
  name(bm: string | null | undefined, en: string | null | undefined): string {
    return (this.i18n.lang() === 'en' ? en || bm : bm || en) ?? '';
  }

  locationName(code: string | null | undefined): string {
    const loc = this.locations().find((l) => l.code === code);
    return loc ? this.name(loc.name_bm, loc.name_en) : code ?? '';
  }

  /** Issuing locations plus any code only referenced by a series or rule (so nothing is hidden). */
  locationCodes(extra: readonly (string | null | undefined)[]): string[] {
    const codes = new Set(this.locations().map((l) => l.code));
    for (const code of extra) if (code) codes.add(code);
    return [...codes];
  }
}

export function problemDetail(err: unknown): string {
  const e = ApiError.from(err);
  return e.problem.detail || e.problem.title || e.code;
}

/** "a, b , c" → ["a", "b", "c"]: comma input of the chips fields, trimmed, no blanks. */
export function splitList(text: string | null | undefined): string[] {
  return (text ?? '')
    .split(',')
    .map((v) => v.trim())
    .filter((v) => v.length > 0);
}
