import {
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  input,
  viewChild,
} from '@angular/core';
import { toCanvas } from 'qrcode';

/** Renders `value` as a QR code on a canvas (qrcode 1.x), as the kiosk's slip QR does. */
@Component({
  selector: 'app-qr-code',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<canvas #canvas [attr.aria-label]="label()" role="img"></canvas>`,
  styles: `
    :host {
      display: inline-block;
      line-height: 0;
      background: #fff;
      border-radius: 12px;
      padding: 8px;
      border: 1px solid var(--hqs-line);
    }
  `,
})
export class QrCodeComponent {
  readonly value = input.required<string>();
  readonly size = input(200);
  readonly label = input('QR code');

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');

  constructor() {
    effect(() => {
      const value = this.value();
      const canvas = this.canvas().nativeElement;
      toCanvas(canvas, value, {
        width: this.size(),
        margin: 1,
        errorCorrectionLevel: 'M',
        color: { dark: '#0F2A3D', light: '#FFFFFF' },
      }).catch((err: unknown) => console.error('QR render failed', err));
    });
  }
}
