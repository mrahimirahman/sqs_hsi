import { inject, Pipe, PipeTransform } from '@angular/core';
import { I18nService } from './i18n.service';

/**
 * `{{ 'key' | t:{n: 3} }}`. Impure so a language change re-evaluates it; lookups are cheap.
 * Components may equally expose `protected readonly t = inject(I18nService).t`.
 */
@Pipe({ name: 't', pure: false })
export class TranslatePipe implements PipeTransform {
  private readonly i18n = inject(I18nService);

  transform(
    key: string,
    params?: Record<string, string | number | null | undefined>,
  ): string {
    return this.i18n.t(key, params);
  }
}
