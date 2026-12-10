import {
  ApplicationConfig,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideQmsApi } from '@hqs/api';
import { COMMON_TRANSLATIONS, provideTranslations } from '@hqs/i18n';
import { DOOR_CONFIG, resolveDoorConfig } from './door-config';
import { DOOR_TRANSLATIONS } from './door.translations';

/** Environment plus `?sp=&key=&device=&poll=&lang=` overrides, resolved once at bootstrap. */
const config = resolveDoorConfig();

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideQmsApi({
      baseUrl: config.apiBase,
      deviceKey: config.deviceKey,
      deviceId: config.deviceId,
    }),
    { provide: DOOR_CONFIG, useValue: config },
    provideTranslations(COMMON_TRANSLATIONS),
    provideTranslations(DOOR_TRANSLATIONS),
  ],
};
