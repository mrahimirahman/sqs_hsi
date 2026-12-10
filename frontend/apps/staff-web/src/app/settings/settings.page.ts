import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { I18nService } from '@hqs/i18n';
import { HisShellComponent } from '../shell/his-shell.component';
import { CategoriesTabComponent } from './categories-tab.component';
import { CountersTabComponent } from './counters-tab.component';
import { LocationsTabComponent } from './locations-tab.component';
import { PreviewTabComponent } from './preview-tab.component';
import { SeriesRulesTabComponent } from './series-rules-tab.component';
import { SeriesTabComponent } from './series-tab.component';
import { SettingsStore } from './settings.store';

type Tab = 'series' | 'rules' | 'counters' | 'categories' | 'locations' | 'preview';

const TABS: readonly Tab[] = ['series', 'rules', 'counters', 'categories', 'locations', 'preview'];

/**
 * `/settings` (REQ-38, ADR-0018): ticket series, series rules, counters, priority categories,
 * locations and journey rules, plus a preview of the series a patient would get. ADMIN edits;
 * MANAGEMENT sees everything read-only.
 */
@Component({
  selector: 'app-settings-page',
  imports: [
    HisShellComponent,
    SeriesTabComponent,
    SeriesRulesTabComponent,
    CountersTabComponent,
    CategoriesTabComponent,
    LocationsTabComponent,
    PreviewTabComponent,
  ],
  providers: [SettingsStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-his-shell [department]="t('staff.settings.title')">
      <div class="his-titlerow">
        <h1 class="his-title">
          {{ t('staff.settings.title') }}
          @if (store.snapshot(); as s) {
            <span class="his-title__sub">{{ s.facility.name || s.facility.code }}</span>
          }
        </h1>
        @if (store.readOnly()) {
          <span class="hqs-chip hqs-chip--amber" data-testid="read-only">{{ t('staff.settings.read_only') }}</span>
        }
        <div class="his-actions">
          <button type="button" class="his-btn" [disabled]="store.loading()" (click)="store.load()">{{ t('staff.shell.refresh') }}</button>
        </div>
      </div>

      @if (store.error(); as err) {
        <p class="hqs-note hqs-note--danger" role="alert" data-testid="settings-error">{{ err }}</p>
      }

      <div class="his-tabs" role="tablist">
        @for (tab of tabs; track tab) {
          <button type="button" role="tab" [attr.aria-selected]="active() === tab" [attr.data-tab]="tab" (click)="active.set(tab)">
            {{ t('staff.settings.tab.' + tab) }}
          </button>
        }
      </div>

      @if (store.snapshot()) {
        @switch (active()) {
          @case ('series') {
            <app-series-tab />
          }
          @case ('rules') {
            <app-series-rules-tab />
          }
          @case ('counters') {
            <app-counters-tab />
          }
          @case ('categories') {
            <app-categories-tab />
          }
          @case ('locations') {
            <app-locations-tab />
          }
          @case ('preview') {
            <app-preview-tab />
          }
        }
      } @else if (store.loading()) {
        <p class="hqs-muted">{{ t('staff.settings.loading') }}</p>
      }
    </app-his-shell>
  `,
})
export class SettingsPage {
  protected readonly store = inject(SettingsStore);
  protected readonly t = inject(I18nService).t;
  protected readonly tabs = TABS;
  protected readonly active = signal<Tab>('series');

  constructor() {
    void this.store.load();
  }
}
