import {
  ApplicationConfig,
  provideBrowserGlobalErrorListeners,
  isDevMode,
} from '@angular/core';
import { provideDeviceHeartbeat, provideQmsApi, rememberDeviceKey } from '@hqs/api';
import { COMMON_TRANSLATIONS, provideTranslations } from '@hqs/i18n';
import { environment } from '../environments/environment';
import { KIOSK_TRANSLATIONS } from './kiosk.translations';
import { provideServiceWorker } from '@angular/service-worker';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideQmsApi({
      baseUrl: environment.apiBase,
      deviceKey: rememberDeviceKey(new URLSearchParams(globalThis.location?.search ?? '').get('key'), environment.deviceKey),
      deviceId: environment.deviceId,
    }),
    provideTranslations(COMMON_TRANSLATIONS),
    provideTranslations(KIOSK_TRANSLATIONS),
    provideDeviceHeartbeat('0.1.0'),
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
  ],
};
