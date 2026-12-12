import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdminApi, SeriesPreview, SeriesPreviewRequest } from '@hqs/api';
import { I18nService } from '@hqs/i18n';
import { categoryLabel, seriesTone } from '../queue/labels';
import { problemDetail, SettingsStore } from './settings.store';

type Mode = 'mrn' | 'department';

/** Tab 6: which series a patient, or a category + department, would get (API-A19). Read-only. */
@Component({
  selector: 'app-preview-tab',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="hqs-card set-section">
      <h2>{{ t('staff.settings.preview.title') }}</h2>
      <p class="hqs-muted">{{ t('staff.settings.preview.hint') }}</p>
      <div class="set-form">
        <label>
          <span>{{ t('staff.settings.preview.location') }}</span>
          <select class="his-select" name="location" [ngModel]="location()" (ngModelChange)="location.set($event)">
            @for (l of store.locations(); track l.code) {
              <option [value]="l.code">{{ l.code }} · {{ store.name(l.name_bm, l.name_en) }}</option>
            }
          </select>
        </label>
        <div class="set-checks" role="radiogroup">
          <label>
            <input type="radio" name="mode" value="mrn" [checked]="mode() === 'mrn'" (change)="mode.set('mrn')" />
            {{ t('staff.settings.preview.by_mrn') }}
          </label>
          <label>
            <input type="radio" name="mode" value="department" [checked]="mode() === 'department'" (change)="mode.set('department')" />
            {{ t('staff.settings.preview.by_department') }}
          </label>
        </div>
        @if (mode() === 'mrn') {
          <label>
            <span>MRN</span>
            <input class="his-input" name="mrn" [ngModel]="mrn()" (ngModelChange)="mrn.set($event)" placeholder="HSI10255" />
          </label>
        } @else {
          <label>
            <span>{{ t('staff.settings.preview.category') }}</span>
            <select class="his-select" name="category" [ngModel]="category()" (ngModelChange)="category.set($event)">
              @for (c of store.categories(); track c.code) {
                <option [value]="c.code">{{ c.code }} · {{ store.name(c.label_bm, c.label_en) }}</option>
              }
            </select>
          </label>
          <label>
            <span>{{ t('staff.settings.preview.department') }}</span>
            <input class="his-input" name="department" [ngModel]="department()" (ngModelChange)="department.set($event)"
              [placeholder]="t('staff.settings.preview.department_hint')" />
          </label>
        }
        @if (declarable().length) {
          <fieldset>
            <legend>{{ t('staff.settings.preview.declared') }}</legend>
            <div class="set-checks">
              @for (c of declarable(); track c.code) {
                <label>
                  <input type="checkbox" [checked]="declared().includes(c.code)" (change)="toggleDeclared(c.code)" />
                  {{ store.name(c.label_bm, c.label_en) || c.code }}
                </label>
              }
            </div>
          </fieldset>
        }
        <div>
          <button type="button" class="hqs-btn hqs-btn--primary" data-action="preview" [disabled]="busy()" (click)="run()">
            {{ t('staff.settings.preview.run') }}
          </button>
        </div>
      </div>

      @if (error(); as err) {
        <p class="hqs-note hqs-note--danger">{{ err }}</p>
      }
      @if (result(); as r) {
        <div class="hqs-card set-result" data-testid="preview-result">
          @if (r.redirect; as redirect) {
            <span class="set-result__series">{{ t('staff.settings.preview.redirect') }}</span>
            <span>{{ store.name(redirect.message_ms, redirect.message_en) }}</span>
          } @else if (r.series; as s) {
            <span class="set-result__series">
              <span [class]="'hqs-series hqs-series--solid hqs-series--' + seriesTone(s.code)">{{ s.code }}</span>
              {{ store.name(s.name_ms, s.name_en) }}
              @if (store.name(s.counters_ms, s.counters_en); as counters) {
                · {{ counters }}
              }
            </span>
          } @else {
            <span>{{ t('staff.settings.preview.no_series') }}</span>
          }
          @if (r.category) {
            <span>{{ t('staff.settings.preview.derived_category') }}: <b>{{ label(r.category) }}</b> ({{ r.category }})</span>
          }
          @if (r.rule; as rule) {
            <span>
              {{ t('staff.settings.preview.matched') }}: <b>{{ t('staff.settings.kind.' + rule.kind) }}</b>
              · {{ t('staff.settings.rules.rank') }} {{ rule.rank }}
              @if (rule.note) {
                · {{ rule.note }}
              }
            </span>
          }
        </div>
      }
    </section>
  `,
})
export class PreviewTabComponent {
  protected readonly store = inject(SettingsStore);
  private readonly api = inject(AdminApi);
  private readonly i18n = inject(I18nService);
  protected readonly t = this.i18n.t;

  protected seriesTone(code: string | null | undefined): string {
    return seriesTone(code);
  }

  protected readonly location = linkedSignal(
    () => this.store.snapshot()?.facility.default_location || this.store.locations()[0]?.code || '',
  );
  protected readonly mode = signal<Mode>('department');
  protected readonly mrn = signal('');
  protected readonly category = signal('STANDARD');
  protected readonly department = signal('');
  protected readonly declared = signal<string[]>([]);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly result = signal<SeriesPreview | null>(null);

  protected readonly declarable = computed(() => this.store.categories().filter((c) => c.declarable && c.active));

  protected label(code: string): string {
    const c = this.store.categories().find((x) => x.code === code);
    return (c && this.store.name(c.label_bm, c.label_en)) || categoryLabel(this.t, code);
  }

  protected toggleDeclared(code: string): void {
    this.declared.update((list) => (list.includes(code) ? list.filter((c) => c !== code) : [...list, code]));
  }

  protected async run(): Promise<void> {
    const body: SeriesPreviewRequest = {};
    if (this.location()) body.location_code = this.location();
    if (this.mode() === 'mrn') {
      const mrn = this.mrn().trim();
      if (mrn) body.mrn = mrn;
    } else {
      if (this.category()) body.category = this.category();
      const department = this.department().trim();
      if (department) body.department = department;
    }
    if (this.declared().length) body.declared_categories = this.declared();

    this.busy.set(true);
    this.error.set(null);
    try {
      this.result.set(await this.api.previewSeries(body));
    } catch (err) {
      this.result.set(null);
      this.error.set(problemDetail(err));
    } finally {
      this.busy.set(false);
    }
  }
}
