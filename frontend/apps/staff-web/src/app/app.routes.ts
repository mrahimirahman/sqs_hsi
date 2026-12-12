import { inject } from '@angular/core';
import { Route } from '@angular/router';
import { configRoleGuard } from './auth/config-role.guard';
import { staffAuthGuard } from './auth/staff-auth.guard';
import { StaffContext } from './auth/staff-context.service';

export const appRoutes: Route[] = [
  {
    path: 'login',
    loadComponent: () => import('./auth/login.page').then((m) => m.LoginPage),
  },
  {
    path: 'call/:stationId/:servicePointId',
    canActivate: [staffAuthGuard],
    loadComponent: () =>
      import('./call-panel/call-panel.page').then((m) => m.CallPanelPage),
  },
  {
    path: 'call',
    // Default station and room come from the session (station_ids claim and acting location).
    redirectTo: () => {
      const ctx = inject(StaffContext);
      return `/call/${encodeURIComponent(ctx.defaultStation())}/${encodeURIComponent(ctx.defaultServicePoint())}`;
    },
  },
  {
    path: 'arrive/:stationId',
    canActivate: [staffAuthGuard],
    loadComponent: () => import('./arrival/arrival.page').then((m) => m.ArrivalPage),
  },
  {
    path: 'arrive',
    redirectTo: () => `/arrive/${encodeURIComponent(inject(StaffContext).defaultStation())}`,
  },
  {
    path: 'pharmacy',
    canActivate: [staffAuthGuard],
    loadComponent: () =>
      import('./pharmacy/pharmacy.page').then((m) => m.PharmacyPage),
  },
  {
    // Lab console (V16): blood-draw counters at LAB-01, HIS chrome like the pharmacy
    path: 'lab',
    canActivate: [staffAuthGuard],
    loadComponent: () => import('./lab/lab.page').then((m) => m.LabPage),
  },
  {
    path: 'settings',
    canActivate: [staffAuthGuard, configRoleGuard],
    loadComponent: () =>
      import('./settings/settings.page').then((m) => m.SettingsPage),
  },
  {
    // SCR-17 "Patient satisfaction" (API-A13): ADMIN or MANAGEMENT, SQS chrome
    path: 'reports/satisfaction',
    canActivate: [staffAuthGuard, configRoleGuard],
    loadComponent: () =>
      import('./reports/satisfaction.page').then((m) => m.SatisfactionPage),
  },
  {
    // wait-time profile (spec/02 §7.1, API-A25/A26): ADMIN or MANAGEMENT, SQS chrome
    path: 'reports/wait-profile',
    canActivate: [staffAuthGuard, configRoleGuard],
    loadComponent: () =>
      import('./reports/wait-profile.page').then((m) => m.WaitProfilePage),
  },
  { path: '', pathMatch: 'full', redirectTo: 'call' },
  { path: '**', redirectTo: 'call' },
];
