import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { StaffContext } from './staff-context.service';

/** `/settings` is for ADMIN (edit) and MANAGEMENT (read-only); everyone else goes to the call panel. */
export const configRoleGuard: CanActivateFn = () =>
  inject(StaffContext).canReadConfig() || inject(Router).createUrlTree(['/call']);
