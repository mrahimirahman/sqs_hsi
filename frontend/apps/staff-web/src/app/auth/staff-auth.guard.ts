import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { StaffSession } from '@hqs/api';

/** Every route but `/login` needs a live staff JWT; otherwise go to the dev login and come back. */
export const staffAuthGuard: CanActivateFn = (_route, state) => {
  const session = inject(StaffSession);
  if (session.isLoggedIn()) return true;
  return inject(Router).createUrlTree(['/login'], {
    queryParams: state.url && state.url !== '/' ? { next: state.url } : {},
  });
};
