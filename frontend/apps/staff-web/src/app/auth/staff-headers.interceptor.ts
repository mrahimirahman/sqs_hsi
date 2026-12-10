import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { I18nService } from '@hqs/i18n';
import { catchError, throwError } from 'rxjs';
import { StaffContext } from './staff-context.service';

const STAFF_PATH = /\/(staff|admin)\//;

/**
 * Adds what the HIS `qms-client` sends with every staff call (docs/spec/08 §2): `X-Acting-User`,
 * `X-Acting-Location` and the UI language. `Authorization` and `Idempotency-Key` already come
 * from `StaffApi` (libs/api). A 401 ends the session and returns to the dev login.
 */
export const staffHeadersInterceptor: HttpInterceptorFn = (req, next) => {
  if (!STAFF_PATH.test(req.url)) return next(req);
  const context = inject(StaffContext);
  const i18n = inject(I18nService);
  const router = inject(Router);

  let headers = req.headers;
  for (const [name, value] of Object.entries(context.actingHeaders())) {
    if (!headers.has(name)) headers = headers.set(name, value);
  }
  if (!headers.has('Accept-Language')) headers = headers.set('Accept-Language', i18n.lang());

  return next(req.clone({ headers })).pipe(
    catchError((err: unknown) => {
      if (err instanceof HttpErrorResponse && err.status === 401) {
        context.logout();
        void router.navigate(['/login'], { queryParams: { reason: 'expired' } });
      }
      return throwError(() => err);
    }),
  );
};
