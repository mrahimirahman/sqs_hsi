import { Injectable, signal } from '@angular/core';

/**
 * One-line transient messages. Apps render `@if (toast.message()) { <div class="hqs-toast">… }`
 * in their root component (the `.hqs-toast` class is in global.scss).
 */
@Injectable({ providedIn: 'root' })
export class ToastService {
  readonly message = signal<string | null>(null);
  private timer: ReturnType<typeof setTimeout> | undefined;

  show(message: string, durationMs = 3000): void {
    clearTimeout(this.timer);
    this.message.set(message);
    this.timer = setTimeout(() => this.message.set(null), durationMs);
  }

  clear(): void {
    clearTimeout(this.timer);
    this.message.set(null);
  }
}
