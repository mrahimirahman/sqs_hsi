import {
  ApplicationConfig,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideQmsApi } from '@hqs/api';
import { COMMON_TRANSLATIONS, provideTranslations } from '@hqs/i18n';
import { environment } from '../environments/environment';
import { KIOSK_TRANSLATIONS } from './kiosk.translations';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideQmsApi({
      baseUrl: environment.apiBase,
      deviceKey: environment.deviceKey,
      deviceId: environment.deviceId,
    }),
    provideTranslations(COMMON_TRANSLATIONS),
    provideTranslations(KIOSK_TRANSLATIONS),
  ],
};
