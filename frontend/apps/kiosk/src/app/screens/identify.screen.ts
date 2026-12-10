import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiError, ProblemCodes } from '@hqs/api';
import { I18nService } from '@hqs/i18n';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'HSI', '0', '⌫'];

/** MRN entry: a large input with an on-screen keypad (MyKad reader and QR scanner come later). */
@Component({
  selector: 'app-identify-screen',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="top">
      <button type="button" class="hqs-btn hqs-btn--secondary" (click)="back.emit()">
        ← {{ t('common.back') }}
      </button>
      <span class="hqs-chip hqs-chip--neutral">{{ t('kiosk.step', { n: 1 }) }}</span>
    </header>

    <section class="hqs-card panel">
      <h1 class="title">{{ t('kiosk.identify.title') }}</h1>
      <p class="hqs-muted">{{ t('kiosk.identify.hint') }}</p>

      <form (ngSubmit)="submit()" class="form">
        <input
          #field
          class="mrn"
          name="mrn"
          type="text"
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          inputmode="text"
          [placeholder]="t('kiosk.identify.placeholder')"
          [ngModel]="mrn()"
          (ngModelChange)="mrn.set($event)"
          [disabled]="busy()"
          aria-label="MRN"
        />

        <div class="keypad" aria-hidden="true">
          @for (key of keys; track key) {
            <button
              type="button"
              class="hqs-btn hqs-btn--secondary key"
              [class.key--wide]="key.length > 1"
              (click)="press(key)"
              [disabled]="busy()"
            >
              {{ key }}
            </button>
          }
        </div>

        @if (errorText()) {
          <div class="hqs-note hqs-note--danger" role="alert">{{ errorText() }}</div>
        }

        <button
          type="submit"
          class="hqs-btn hqs-btn--primary hqs-btn--lg hqs-btn--block"
          [disabled]="busy() || !mrn().trim()"
        >
          {{ busy() ? t('common.loading') : t('kiosk.identify.submit') }}
        </button>
      </form>
    </section>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 20px;
      min-height: 100%;
    }
    .top {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .panel {
      display: grid;
      gap: 16px;
      padding: 24px;
    }
    .title {
      font-size: 28px;
      font-weight: 700;
      color: var(--hqs-navy);
    }
    .form {
      display: grid;
      gap: 16px;
    }
    .mrn {
      width: 100%;
      height: 72px;
      padding: 0 20px;
      font: inherit;
      font-size: 32px;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--hqs-navy);
      border: 2px solid var(--hqs-border-strong);
      border-radius: var(--hqs-radius);
      background: var(--hqs-surface);
    }
    .mrn:focus {
      outline: none;
      border-color: var(--hqs-teal);
      box-shadow: 0 0 0 4px rgba(15, 118, 110, 0.18);
    }
    .keypad {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
    }
    .key {
      min-height: 64px;
      font-size: 24px;
    }
    .key--wide {
      font-size: 20px;
    }
  `,
})
export class IdentifyScreen {
  protected readonly t = inject(I18nService).t;
  protected readonly keys = KEYS;

  readonly busy = input(false);
  readonly error = input<ApiError | null>(null);
  readonly back = output<void>();
  readonly find = output<string>();

  protected readonly mrn = signal('');
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');

  protected readonly errorText = computed(() => {
    const err = this.error();
    if (!err) return '';
    if (err.status === 404 || err.is(ProblemCodes.NotFound)) {
      return this.t('kiosk.identify.not_found');
    }
    if (err.status === 0 || err.status === 401 || err.status === 403) {
      return this.t('kiosk.error.device');
    }
    return err.problem.detail || this.t('common.error.generic');
  });

  protected press(key: string): void {
    if (key === '⌫') this.mrn.update((v) => v.slice(0, -1));
    else this.mrn.update((v) => (v + key).toUpperCase());
    this.field().nativeElement.focus();
  }

  protected submit(): void {
    const value = this.mrn().trim();
    if (value && !this.busy()) this.find.emit(value);
  }
}
