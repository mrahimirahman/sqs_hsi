import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
} from '@angular/core';
import { PwaBarsComponent, ToastService } from '@hqs/ui';
import { environment } from '../environments/environment';
import { KioskFlow } from './kiosk-flow.service';
import { KioskHeaderComponent } from './kiosk-header.component';
import { IdentifyScreen } from './screens/identify.screen';
import { PaymentScreen } from './screens/payment.screen';
import { ResultScreen } from './screens/result.screen';
import { TicketScreen } from './screens/ticket.screen';
import { WelcomeScreen } from './screens/welcome.screen';

/**
 * Kiosk shell (768×1024 portrait touch): the navy header band above the current screen, switched from
 * `KioskFlow.step`; resets when idle. Each screen fills the rest of the height (see `.kiosk-screen` in styles.scss).
 */
@Component({
  selector: 'app-root',
  imports: [
    KioskHeaderComponent,
    WelcomeScreen,
    IdentifyScreen,
    ResultScreen,
    PaymentScreen,
    TicketScreen,
    PwaBarsComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'kiosk-shell',
    '(pointerdown)': 'touched()',
    '(keydown)': 'touched()',
  },
  template: `
    <app-kiosk-header />
    @switch (flow.step()) {
      @case ('identify') {
        <app-identify-screen
          [busy]="flow.busy()"
          [error]="flow.error()"
          (back)="flow.back()"
          (find)="flow.identify($event)"
        />
      }
      @case ('result') {
        <app-result-screen
          [result]="flow.identified()!"
          [busy]="flow.busy()"
          [canCheckIn]="flow.canCheckIn()"
          [opensAt]="flow.opensAt()"
          [error]="flow.error()"
          [redirect]="flow.redirect()"
          [declared]="flow.declared()"
          (back)="flow.back()"
          (checkIn)="flow.checkIn()"
          (toggleDeclared)="flow.toggleDeclared($event)"
          (done)="flow.reset()"
        />
      }
      @case ('payment') {
        <app-payment-screen
          [payment]="flow.payment()!"
          [busy]="flow.busy()"
          [error]="flow.error()"
          [now]="flow.now()"
          (giveUp)="flow.cancelPayment()"
        />
      }
      @case ('ticket') {
        <app-ticket-screen [ticket]="flow.ticket()!" (done)="flow.reset()" (addFamily)="flow.addFamilyMember()" />
      }
      @default {
        <app-welcome-screen (start)="flow.begin()" />
      }
    }
    <hqs-pwa-bars [showInstall]="false" />
    @if (toast.message(); as message) {
      <div class="hqs-toast" role="status">{{ message }}</div>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      height: 100vh;
      height: 100dvh;
      background: var(--hqs-bg);
    }
  `,
})
export class App {
  protected readonly flow = inject(KioskFlow);
  protected readonly toast = inject(ToastService);
  private idleTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    // Any screen other than welcome and ticket (which has its own countdown) returns when idle.
    effect(() => {
      this.flow.step();
      this.armIdleTimer();
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.idleTimer));
  }

  protected touched(): void {
    this.armIdleTimer();
  }

  private armIdleTimer(): void {
    clearTimeout(this.idleTimer);
    const step = this.flow.step();
    if (step === 'welcome' || step === 'ticket') return;
    this.idleTimer = setTimeout(
      () => this.flow.reset(),
      environment.idleReturnSeconds * 1000,
    );
  }
}
