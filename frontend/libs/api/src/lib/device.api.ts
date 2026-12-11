import { inject, Injectable } from '@angular/core';
import { ApiHttp } from './http';
import { DisplaySnapshot, DoorSnapshot, HeartbeatRequest } from './models';

/**
 * TV and door display endpoints (device key). The SSE streams need the `X-Device-Key` header,
 * so open them with the fetch-based reader of `@hqs/sse` and pass `deviceHeaders()`.
 */
@Injectable({ providedIn: 'root' })
export class DeviceDisplaysApi {
  private readonly http = inject(ApiHttp);

  /** API-D05. Polling fallback for the TV. */
  displaySnapshot(deviceId = this.deviceId()): Promise<DisplaySnapshot> {
    return this.http.get<DisplaySnapshot>(
      `/device/displays/${encodeURIComponent(deviceId)}/snapshot`,
      { headers: this.deviceHeaders() },
    );
  }

  /** API-D04. */
  displayStreamUrl(deviceId = this.deviceId()): string {
    return this.http.url(`/device/displays/${encodeURIComponent(deviceId)}/stream`);
  }

  /** API-D07. Polling fallback for a door display. */
  doorSnapshot(servicePointId: string): Promise<DoorSnapshot> {
    return this.http.get<DoorSnapshot>(
      `/device/doors/${encodeURIComponent(servicePointId)}/snapshot`,
      { headers: this.deviceHeaders() },
    );
  }

  /** API-D06. */
  doorStreamUrl(servicePointId: string): string {
    return this.http.url(`/device/doors/${encodeURIComponent(servicePointId)}/stream`);
  }

  /** API-D09. Reports the device every minute; see `provideDeviceHeartbeat`. */
  heartbeat(request: HeartbeatRequest): Promise<{ device_id: string; server_time: string }> {
    return this.http.post<{ device_id: string; server_time: string }>('/device/heartbeat', request, { headers: this.deviceHeaders() });
  }

  hasDeviceKey(): boolean {
    return !!this.http.config.deviceKey;
  }

  /** Headers for a fetch-based stream or snapshot call. */
  deviceHeaders(): Record<string, string> {
    const key = this.http.config.deviceKey;
    return key ? { 'X-Device-Key': key } : {};
  }

  private deviceId(): string {
    const id = this.http.config.deviceId;
    if (!id) throw new Error('QMS_API_CONFIG.deviceId is not configured');
    return id;
  }
}
