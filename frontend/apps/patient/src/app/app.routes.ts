import { Route } from '@angular/router';
import { NoTokenPage } from './no-token.page';

export const appRoutes: Route[] = [
  {
    path: 't/:token',
    loadComponent: () =>
      import('./tracker/tracker.page').then((m) => m.TrackerPage),
  },
  { path: '**', component: NoTokenPage },
];
