import { Route } from '@angular/router';
import { NoTokenPage } from './no-token.page';

export const appRoutes: Route[] = [
  {
    path: 't/:token',
    loadComponent: () =>
      import('./tracker/tracker.page').then((m) => m.TrackerPage),
  },
  {
    path: 'daftar',
    loadComponent: () =>
      import('./self-checkin/self-checkin.page').then((m) => m.SelfCheckinPage),
  },
  { path: '**', component: NoTokenPage },
];
