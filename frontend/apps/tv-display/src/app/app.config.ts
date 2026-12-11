import {
  ApplicationConfig,
  provideBrowserGlobalErrorListeners,
  isDevMode,
} from '@angular/core';
import { provideDeviceHeartbeat, provideQmsApi } from '@hqs/api';
import { COMMON_TRANSLATIONS, provideTranslations } from '@hqs/i18n';
import { resolveTvConfig, TV_CONFIG } from './tv-config';
import { TV_TRANSLATIONS } from './tv.translations';
import { provideServiceWorker } from '@angular/service-worker';

/** Environment plus `?device=&key=&poll=&lang=` overrides, resolved once at bootstrap. */
const config = resolveTvConfig();

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideQmsApi({
      baseUrl: config.apiBase,
      deviceKey: config.deviceKey,
      deviceId: config.deviceId,
    }),
    { provide: TV_CONFIG, useValue: config },
    provideTranslations(COMMON_TRANSLATIONS),
    provideTranslations(TV_TRANSLATIONS),
    provideDeviceHeartbeat('0.1.0'),
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
  ],
};
