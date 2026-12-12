import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  ApplicationConfig,
  provideBrowserGlobalErrorListeners,
  isDevMode,
} from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { provideQmsApi } from '@hqs/api';
import { COMMON_TRANSLATIONS, provideTranslations } from '@hqs/i18n';
import { environment } from '../environments/environment';
import { appRoutes } from './app.routes';
import { staffHeadersInterceptor } from './auth/staff-headers.interceptor';
import { LAB_TRANSLATIONS } from './lab/lab.translations';
import { STAFF_TRANSLATIONS } from './staff.translations';
import { provideServiceWorker } from '@angular/service-worker';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(appRoutes, withComponentInputBinding()),
    provideQmsApi({ baseUrl: environment.apiBase }),
    // Registered after provideQmsApi so the HIS acting headers ride on every staff request.
    provideHttpClient(withInterceptors([staffHeadersInterceptor])),
    provideTranslations(COMMON_TRANSLATIONS),
    provideTranslations(STAFF_TRANSLATIONS),
    provideTranslations(LAB_TRANSLATIONS),
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
  ],
};
