import {
  ApplicationConfig,
  isDevMode,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { provideQmsApi } from '@hqs/api';
import { COMMON_TRANSLATIONS, provideTranslations } from '@hqs/i18n';
import { environment } from '../environments/environment';
import { appRoutes } from './app.routes';
import { PATIENT_TRANSLATIONS } from './patient.translations';
import { LAB_TRACKER_TRANSLATIONS } from './tracker/lab-status';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(appRoutes, withComponentInputBinding()),
    provideQmsApi({ baseUrl: environment.apiBase }),
    provideTranslations(COMMON_TRANSLATIONS),
    provideTranslations(PATIENT_TRANSLATIONS),
    provideTranslations(LAB_TRACKER_TRANSLATIONS),
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
  ],
};
