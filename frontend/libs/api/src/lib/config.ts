import { provideHttpClient } from '@angular/common/http';
import {
  EnvironmentProviders,
  InjectionToken,
  makeEnvironmentProviders,
} from '@angular/core';

export interface QmsApiConfig {
  /** Base path of the REST API, e.g. `/api/v1` (proxied in dev) or an absolute URL. */
  baseUrl: string;
  /** Sent as `X-Device-Key` by the device services (kiosk, TV, door). */
  deviceKey?: string;
  /** The device's registry id, e.g. `kiosk-1`; used for snapshot and stream paths. */
  deviceId?: string;
}

export const QMS_API_CONFIG = new InjectionToken<QmsApiConfig>(
  'QMS_API_CONFIG',
  { providedIn: 'root', factory: () => ({ baseUrl: '/api/v1' }) },
);

/** Registers the HTTP client and the API configuration for an application. */
export function provideQmsApi(config: QmsApiConfig): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideHttpClient(),
    { provide: QMS_API_CONFIG, useValue: normalise(config) },
  ]);
}

function normalise(config: QmsApiConfig): QmsApiConfig {
  return { ...config, baseUrl: config.baseUrl.replace(/\/+$/, '') };
}
