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
import { applyKey, KeypadKey, KeypadMode, keypadRows, otherMode } from './keypad';


/**
 * MRN entry (SQS HSI K2): a large input with an on-screen keypad, digits or QWERTY A–Z behind an ABC / 123 toggle
 * (MyKad reader and QR scanner come later);
 * Back and the step sit in the footer bar.
 */
@Component({
  selector: 'app-identify-screen',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'kiosk-screen' },
  template: `
    <main class="kiosk-main main">
      <div class="intro">
        <h1 class="kiosk-title">{{ t('kiosk.identify.title') }}</h1>
        <p class="kiosk-body kiosk-muted">{{ t('kiosk.identify.hint') }}</p>
      </div>

      <form (ngSubmit)="submit()" class="form">
        <div class="field">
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
          <span class="field__icon hqs-icon" aria-hidden="true">badge</span>
        </div>

        <div class="keypad" aria-hidden="true" [attr.data-mode]="mode()">
          @for (row of rows(); track $index) {
            <div class="keypad__row">
              @for (key of row; track key.kind + key.value) {
                <button
                  type="button"
                  class="key kiosk-press"
                  [class.key--char]="key.kind === 'char'"
                  [class.key--wide]="key.kind === 'prefix'"
                  [class.key--delete]="key.kind === 'delete'"
                  [class.key--toggle]="key.kind === 'toggle'"
                  [style.flex-grow]="key.span"
                  [attr.data-key]="key.kind === 'char' || key.kind === 'prefix' ? key.value : key.kind"
                  (click)="press(key)"
                  [disabled]="busy()"
                >
                  @switch (key.kind) {
                    @case ('delete') {
                      <span class="hqs-icon" aria-hidden="true">backspace</span>
                      <span class="key__label">{{ t('kiosk.identify.delete') }}</span>
                    }
                    @case ('toggle') {
                      <span class="hqs-icon" aria-hidden="true">{{ mode() === 'digits' ? 'keyboard' : 'dialpad' }}</span>
                      <span class="key__label">{{ t(mode() === 'digits' ? 'kiosk.identify.mode.letters' : 'kiosk.identify.mode.digits') }}</span>
                    }
                    @default {
                      {{ key.value }}
                    }
                  }
                </button>
              }
            </div>
          }
        </div>

        @if (errorText()) {
          <div class="hqs-note hqs-note--danger kiosk-note" role="alert">
            <span class="hqs-icon" aria-hidden="true">error</span>
            <span>{{ errorText() }}</span>
          </div>
        }

        <button
          type="submit"
          class="hqs-btn hqs-btn--primary hqs-btn--lg hqs-btn--block"
          [disabled]="busy() || !mrn().trim()"
        >
          @if (busy()) {
            <span class="hqs-icon kiosk-spin" aria-hidden="true">progress_activity</span>
          }
          {{ busy() ? t('common.loading') : t('kiosk.identify.submit') }}
        </button>
      </form>
    </main>

    <footer class="kiosk-foot">
      <button type="button" class="hqs-btn hqs-btn--secondary" (click)="back.emit()">
        <span class="hqs-icon" aria-hidden="true">arrow_back</span>
        {{ t('common.back') }}
      </button>
      <span class="hqs-chip hqs-chip--neutral">{{ t('kiosk.step', { n: 1 }) }}</span>
    </footer>
  `,
  styles: `
    .main {
      justify-content: center;
    }
    .intro {
      display: flex;
      flex-direction: column;
      gap: var(--hqs-space-xs);
      text-align: center;
    }
    .form {
      display: flex;
      flex-direction: column;
      gap: var(--hqs-space-md);
    }
    .field {
      position: relative;
    }
    .mrn {
      width: 100%;
      min-height: 88px;
      padding: 0 72px 0 var(--hqs-space-xl);
      font: inherit;
      font-size: 36px;
      font-weight: 700;
      letter-spacing: 0.06em;
      font-variant-numeric: tabular-nums;
      text-transform: uppercase;
      color: var(--hqs-text);
      caret-color: var(--hqs-teal);
      border: 2px solid var(--hqs-teal);
      border-radius: var(--hqs-radius-lg);
      background: var(--hqs-surface);
      transition: box-shadow var(--hqs-ease-state);
    }
    .mrn::placeholder {
      color: var(--hqs-muted);
      font-weight: 500;
      letter-spacing: 0;
      font-size: 28px;
    }
    .mrn:focus {
      outline: none;
      box-shadow: 0 0 0 4px rgba(15, 118, 110, 0.18);
    }
    .mrn:disabled {
      background: var(--hqs-bg);
    }
    .field__icon {
      position: absolute;
      right: var(--hqs-space-lg);
      top: 50%;
      transform: translateY(-50%);
      font-size: 32px;
      color: var(--hqs-muted);
      pointer-events: none;
    }
    .keypad {
      display: flex;
      flex-direction: column;
      gap: var(--hqs-space-xs);
      padding: var(--hqs-space-md);
      border: 1px solid var(--hqs-line);
      border-radius: var(--hqs-radius-lg);
      background: var(--hqs-surface);
    }
    .keypad__row {
      display: flex;
      justify-content: center;
      gap: var(--hqs-space-xs);
    }
    .keypad__row > .key {
      flex: 1 1 0;
      min-width: 64px;
    }
    /* QWERTY: every letter one tenth of the row, so the shorter rows centre like a keyboard */
    .keypad[data-mode='letters'] .keypad__row > .key--char {
      flex: 0 0 calc((100% - 9 * var(--hqs-space-xs)) / 10);
    }
    .key {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: var(--hqs-space-xs);
      min-height: 72px;
      border: 1px solid var(--hqs-line);
      border-radius: var(--hqs-radius);
      background: var(--hqs-bg);
      color: var(--hqs-text);
      font-size: 32px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      cursor: pointer;
    }
    .key:active:not(:disabled) {
      background: var(--hqs-teal);
      border-color: var(--hqs-teal);
      color: var(--hqs-on-dark);
    }
    .key:disabled {
      opacity: 0.55;
      cursor: default;
    }
    .key--wide {
      font-size: 26px;
      letter-spacing: 0.04em;
    }
    .key--delete {
      background: var(--hqs-surface);
      letter-spacing: 0;
    }
    .key--delete .hqs-icon {
      font-size: 30px;
    }
    .key__label {
      font-size: 24px;
    }
    .key--toggle {
      background: var(--hqs-teal-soft);
      border-color: var(--hqs-teal);
      color: var(--hqs-teal);
      letter-spacing: 0.04em;
    }
    .key--toggle .hqs-icon {
      font-size: 30px;
    }
    .keypad[data-mode='letters'] .key {
      font-size: 28px;
    }
    .keypad[data-mode='letters'] .key__label,
    .keypad[data-mode='letters'] .key--wide {
      font-size: 24px;
    }
  `,
})
export class IdentifyScreen {
  protected readonly t = inject(I18nService).t;

  readonly busy = input(false);
  readonly error = input<ApiError | null>(null);
  readonly back = output<void>();
  readonly find = output<string>();

  protected readonly mrn = signal('');
  /** Digit pad by default (MRNs are HSI + digits); the toggle key switches to A–Z for other identifiers. */
  protected readonly mode = signal<KeypadMode>('digits');
  protected readonly rows = computed(() => keypadRows(this.mode()));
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

  protected press(key: KeypadKey): void {
    if (key.kind === 'toggle') this.mode.update(otherMode);
    else this.mrn.update((v) => applyKey(v, key));
    this.field().nativeElement.focus();
  }

  protected submit(): void {
    const value = this.mrn().trim();
    if (value && !this.busy()) this.find.emit(value);
  }
}
