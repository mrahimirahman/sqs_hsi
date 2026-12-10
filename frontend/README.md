# HQS frontend

Nx 24 workspace (Angular 22, standalone components, signals, zoneless, SCSS, vitest) with the
Angular apps of the Queue Management System and their shared libraries. See
`docs/plan/01-walking-skeleton.md` for the slice this implements (T-09).

| Project | Kind | Dev port | Production path | Status |
|---|---|---|---|---|
| `apps/patient` | Patient tracker PWA (`/t/:token`) | 4200 | `/patient/` | implemented |
| `apps/kiosk` | Check-in kiosk (768×1024 touch) | 4201 | `/kiosk/` | implemented |
| `apps/tv-display` | Waiting-area TV: now calling + three recent per station, numbers and rooms only | 4202 | `/tv/` | implemented |
| `apps/door-display` | Door display per service point: current ticket, status, next two | 4203 | `/door/` | implemented |
| `apps/staff-web` | Temporary staff console: dev login, call panel (SCR-11), pharmacy console (SCR-13) | 4204 | `/staff/` | implemented |
| `libs/api` (`@hqs/api`) | Typed client for `/api/v1` (OpenAPI in `backend/qms-api`) | | | |
| `libs/sse` (`@hqs/sse`) | SSE client: EventSource, fetch reader with headers, polling fallback | | | |
| `libs/ui` (`@hqs/ui`) | Design tokens, global styles, `hqs-ticket`, `hqs-journey-list`, toast | | | |
| `libs/i18n` (`@hqs/i18n`) | Bahasa Melayu (default) and English | | | |

## Prerequisites

Node 24 (22 LTS also works), npm 11. Install once with `npm ci`.

## Running the apps

Every app has a `proxy.conf.mjs` that forwards `/api` to the backend on `http://localhost:8080`
(override with `QMS_API_TARGET=http://localhost:8090` when that port is taken), so start `qms-core`
first (dev profile, dev device keys `dev-kiosk-1`, `dev-tv-1`, `dev-tv-2`, `dev-door-1`).

```bash
npx nx serve patient        # http://localhost:4200
npx nx serve kiosk          # http://localhost:4201
npx nx serve tv-display     # http://localhost:4202  (?device=tv-2&key=dev-tv-2, ?lang=en, ?poll=10)
npx nx serve door-display   # http://localhost:4203  (?sp=ORT-R4, ?lang=en)
npx nx serve staff-web      # http://localhost:4204  (dev login: drsiti / CLINIC / CLN-ORT / ORT-R3; ph1 / PHARMACY / PHM-OP / PHM-C2)
```

Device key and id of the kiosk come from `apps/kiosk/src/environments/environment.ts`
(`dev-kiosk-1` / `kiosk-1`, API base `/api/v1`). The backend builds tracker links from
`hqs.public-base-url` (default `http://localhost:4200`), which is where the patient app runs in dev.

## Demo flow (kiosk → patient tracker)

1. Backend on `:8080` with seed data; make sure the patient has an appointment today
   (`POST /mock/emit/adt` and `POST /mock/emit/siu` on the HIS mock, see the plan).
2. `npx nx serve kiosk` and open <http://localhost:4201>. Choose **Masukkan MyKad** or
   **Imbas kod QR** (both open MRN entry in the skeleton), type the MRN (e.g. `HSI10255`), **Cari**.
3. Check the appointments and press **Daftar masuk**. The ticket screen shows the number, a QR code
   of the tracker URL and the journey; it returns to the welcome screen after 20 s.
   - A second check-in the same day gets HTTP 409 `ALREADY_CHECKED_IN`; the kiosk fetches the
     existing visit and shows the same ticket again.
   - Too early gets HTTP 425 `BEFORE_WINDOW`; the kiosk shows `opens_at`.
4. `npx nx serve patient` and open the printed tracker URL, e.g.
   <http://localhost:4200/t/%3Ctoken%3E> (scan the QR code with a phone on the same network, or copy
   the URL from the kiosk's print view). The tracker shows the position, estimate, "now calling"
   and the journey; it listens to `GET /api/v1/public/visits/{token}/stream` and polls the snapshot
   every 10 s whenever the stream is down.
5. In `staff-web` (or with curl) call next at the station: the tracker switches to the full-screen
   "Giliran anda sekarang"; serve-complete through to the end shows "Lawatan selesai" with the
   per-station times. A token past expiry (HTTP 410) shows "Link ini telah tamat tempoh".

Switch BM/EN with the toggle in the patient header or the language buttons on the kiosk.

## Checks

```bash
npx nx run-many -t lint,test,build   # all apps and libs (libs have no test target)
```

## Docker image

`Dockerfile` builds all five apps (`node:24-alpine`) and serves them with `nginx:1.27-alpine`.
`nginx/default.conf.template` is rendered by the image's envsubst with `QMS_API_UPSTREAM`:

```bash
docker build -t hqs-frontend .
docker run -p 8081:80 -e QMS_API_UPSTREAM=http://host.docker.internal:8080 hqs-frontend
```

Routes: `/patient/`, `/kiosk/`, `/tv/`, `/door/`, `/staff/` (each app built with the matching
`baseHref`), `/t/<token>` serves the patient app so printed tracker links work, `/api/` is proxied
with SSE-friendly settings (`proxy_buffering off`, `proxy_read_timeout 1h`, HTTP/1.1), `/healthz`
returns 200. Set the backend's `QMS_PUBLIC_BASE_URL` to the nginx origin so kiosk QR codes point at
`/t/<token>` on the same host.

## Conventions

- Standalone components, `inject()`, signals and `ChangeDetectionStrategy.OnPush`; no NgModules.
- API JSON is snake_case; errors are RFC 9457 problems surfaced as `ApiError` (`code`, `opens_at`,
  `tracker_token`).
- Strings go through `@hqs/i18n`: shared keys in `COMMON_TRANSLATIONS`, app keys next to each app
  and registered with `provideTranslations()`.
- Design tokens are CSS custom properties in `libs/ui/src/lib/styles/tokens.scss`; apps import
  `global.scss` from their `styles.scss`.
- Project tags: apps `type:app`, libraries `type:lib` (enforced by `@nx/enforce-module-boundaries`).
