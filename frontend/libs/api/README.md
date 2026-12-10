# @hqs/api

Typed client for the QMS REST API (`backend/qms-api/src/main/resources/openapi.yaml`, base path `/api/v1`).

- `provideQmsApi({ baseUrl, deviceKey?, deviceId? })` registers `HttpClient` and the configuration.
- `PublicVisitsApi` (tracker), `KioskApi` (identify, check-in), `DeviceDisplaysApi` (TV and door snapshots and stream URLs),
  `StaffApi` + `StaffSession` (dev login JWT and queue commands), `AdminApi` (KPIs, integration health).
- Every call returns a Promise and rejects with `ApiError` carrying the RFC 9457 problem (`code`, `opens_at`, `tracker_token`).
- `models.ts` mirrors the OpenAPI schemas and the SSE payloads in snake_case.
