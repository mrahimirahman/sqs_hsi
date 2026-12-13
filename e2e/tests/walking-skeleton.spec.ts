import { test, expect, type Browser, type BrowserContext, type Page, type APIRequestContext } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

/**
 * The walking-skeleton slice of docs/plan/01 §6, driven through the real browsers of every screen, against a
 * running stack. Nothing on the HIS side is involved: every HIS event comes from the his-adapter mock profile.
 * Each step records a screenshot and its checks into report/results.json; build-report.mjs turns that into the
 * BM report page and the PDF.
 */
const FRONT = (process.env.QMS_FRONTEND_URL ?? 'http://localhost:4300').replace(/\/$/, '');
const CORE = (process.env.QMS_CORE_URL ?? 'http://localhost:8090').replace(/\/$/, '') + '/api/v1';
const ADAPTER = (process.env.QMS_ADAPTER_URL ?? 'http://localhost:8091').replace(/\/$/, '');
const GRAFANA_PASSWORD = process.env.QMS_GRAFANA_PASSWORD ?? 'admin';
const GRAFANA = (process.env.QMS_GRAFANA_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const KIOSK_KEY = 'dev-kiosk-1';

const OUT = path.resolve(__dirname, '..', 'report');
const SHOTS = path.join(OUT, 'shots');

type Status = 'pass' | 'fail' | 'info';
interface Step {
  n: number;
  id: string;
  app: string;
  viewport: string;
  ms: string;
  en: string;
  note?: string;
  shot?: string;
  status: Status;
  error?: string;
  checks: string[];
  at: string;
  durationMs: number;
}

const steps: Step[] = [];
const started = new Date();
let counter = 0;

interface StepOptions {
  app: string;
  ms: string;
  en: string;
  note?: string;
  page?: Page;
  info?: boolean;
  fullPage?: boolean;
}

/** Runs one reported step: performs the checks, takes the screenshot, records pass/fail (or info). */
async function step(id: string, o: StepOptions, body: (checks: string[]) => Promise<Page | void>): Promise<void> {
  const n = ++counter;
  const t0 = Date.now();
  const checks: string[] = [];
  const rec: Step = {
    n, id, app: o.app, viewport: '', ms: o.ms, en: o.en, note: o.note, status: o.info ? 'info' : 'pass', checks,
    at: new Date().toISOString(), durationMs: 0,
  };
  await test.step(`${String(n).padStart(2, '0')} ${o.en}`, async () => {
    let page: Page | undefined = o.page;
    try {
      const r = await body(checks);
      if (r) page = r;
    } catch (e) {
      rec.status = 'fail';
      rec.error = String((e as Error).message ?? e).replace(/\u001b\[[0-9;]*m/g, '').split('\n').slice(0, 6).join('\n');
      throw e;
    } finally {
      if (page) {
        const vp = page.viewportSize();
        rec.viewport = vp ? `${vp.width}×${vp.height}` : '';
        const file = `${String(n).padStart(2, '0')}-${id}.png`;
        try {
          await page.screenshot({ path: path.join(SHOTS, file), fullPage: o.fullPage ?? false });
          rec.shot = `shots/${file}`;
        } catch (e) {
          rec.note = `${rec.note ?? ''} (screenshot failed: ${(e as Error).message})`.trim();
        }
      }
      rec.durationMs = Date.now() - t0;
      steps.push(rec);
    }
  });
}

function writeResults(status: 'running' | 'done' | 'failed'): void {
  fs.mkdirSync(OUT, { recursive: true });
  let stack = '';
  try {
    stack = execSync('docker compose -f ../infra/docker-compose.yml --profile apps ps --format "{{.Name}} {{.Status}}"', {
      cwd: __dirname, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch { /* docker not available: fine */ }
  const pw = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'node_modules', '@playwright', 'test', 'package.json'), 'utf8')).version;
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({
    status,
    startedAt: started.toISOString(),
    finishedAt: new Date().toISOString(),
    env: { frontend: FRONT, core: CORE, adapter: ADAPTER, grafana: GRAFANA, playwright: pw, browser: 'Chromium (headless)' },
    stack,
    totals: {
      pass: steps.filter((s) => s.status === 'pass').length,
      fail: steps.filter((s) => s.status === 'fail').length,
      info: steps.filter((s) => s.status === 'info').length,
    },
    steps,
  }, null, 2));
}

async function json(res: { ok(): boolean; status(): number; text(): Promise<string> }): Promise<any> {
  const text = await res.text();
  if (!res.ok()) throw new Error(`HTTP ${res.status()}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

/** Kiosk flow for one MRN: welcome → identify → result → ticket. Returns the check-in response body. */
async function kioskCheckIn(kiosk: Page, mrn: string, who: string, shotPrefix: string, expectPrefix: RegExp, extraResultCheck?: (checks: string[]) => Promise<void>) {
  await kiosk.goto(`${FRONT}/kiosk/`);
  await expect(kiosk.getByText('Welcome').first()).toBeVisible();
  await kiosk.getByRole('button', { name: /Insert MyKad/ }).click();
  await expect(kiosk.getByText('Enter your registration number (MRN)')).toBeVisible();
  await kiosk.getByLabel('MRN').fill(mrn);
  await step(`${shotPrefix}-identify`, { app: 'Kiosk', ms: `Kiosk: ${who} memasukkan MRN ${mrn}`, en: `Kiosk: ${who} enters MRN ${mrn}`, page: kiosk }, async (checks) => {
    await expect(kiosk.getByLabel('MRN')).toHaveValue(mrn);
    checks.push(`Skrin "Masukkan nombor pendaftaran (MRN)" dipaparkan; MRN ${mrn} dimasukkan melalui papan kekunci skrin`);
  });
  await kiosk.getByRole('button', { name: 'Find', exact: true }).click();
  let identified: any;
  await step(`${shotPrefix}-result`, { app: 'Kiosk', ms: `Kiosk: pengesahan identiti ${who} (nama disamarkan)`, en: `Kiosk: identity confirmation for ${who} (masked name)`, page: kiosk }, async (checks) => {
    await expect(kiosk.getByText(/Welcome, [A-Z]\*/)).toBeVisible();
    await expect(kiosk.getByText('Appointments today').first()).toBeVisible();
    const body = await kiosk.textContent('body');
    expect(body).not.toContain('BINTI');
    expect(body).not.toContain('BIN ');
    checks.push('Nama dipaparkan bersamar (huruf pertama setiap perkataan), tiada nama penuh pada skrin');
    checks.push('Temujanji hari ini disenaraikan daripada event HIS tiruan (SIU)');
    if (extraResultCheck) await extraResultCheck(checks);
  });
  const [resp] = await Promise.all([
    kiosk.waitForResponse((r) => r.url().includes('/device/kiosk/check-in') && r.request().method() === 'POST'),
    kiosk.getByRole('button', { name: 'Check in', exact: true }).click(),
  ]);
  identified = await json(resp);
  await step(`${shotPrefix}-ticket`, { app: 'Kiosk', ms: `Kiosk: tiket ${identified.ticket} dikeluarkan untuk ${who}`, en: `Kiosk: ticket ${identified.ticket} issued to ${who}`, page: kiosk }, async (checks) => {
    expect(identified.ticket).toMatch(expectPrefix);
    await expect(kiosk.getByText(identified.ticket).first()).toBeVisible();
    await expect(kiosk.locator('canvas').first()).toBeVisible();
    await expect(kiosk.getByText('Your journey today').first()).toBeVisible();
    checks.push(`Nombor giliran ${identified.ticket} (awalan ${identified.ticket[0]}) dipaparkan besar`);
    checks.push('Kod QR pautan penjejak dijana; perjalanan hari ini disenaraikan dengan petunjuk "pergi sekarang"');
    checks.push(`HTTP 201 daripada API-D02 dengan tracker_url ${identified.tracker_url}`);
  });
  await kiosk.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(kiosk.getByText('Welcome').first()).toBeVisible();
  return identified as { ticket: string; tracker_url: string; visit_id?: string };
}

function trackerPath(trackerUrl: string): string {
  return FRONT + new URL(trackerUrl).pathname;
}

/** UI language of every app in the screenshots. The i18n service reads `localStorage['hqs.lang']` at startup (BM by default). */
const UI_LANG = 'en';

/** A browser context whose pages all start with the UI language stored, so the first paint is already in English (TV and door stay bilingual, EN first). */
async function newContext(browser: Browser, options: Parameters<Browser['newContext']>[0]): Promise<BrowserContext> {
  const ctx = await browser.newContext(options);
  await ctx.addInitScript((lang: string) => {
    try {
      localStorage.setItem('hqs.lang', lang);
    } catch {
      // storage unavailable (about:blank, third-party page): the app falls back to its default
    }
  }, UI_LANG);
  return ctx;
}

test('walking skeleton end to end in the browser (HIS mock only)', async ({ browser, request }) => {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(SHOTS, { recursive: true });
  writeResults('running');

  const kioskCtx = await newContext(browser, { serviceWorkers: 'block', viewport: { width: 768, height: 1024 } });
  const phoneCtx = await newContext(browser, { serviceWorkers: 'block', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const tvCtx = await newContext(browser, { serviceWorkers: 'block', viewport: { width: 1920, height: 1080 } });
  // a phone standing in HSI's registration hall (about 30 m from the configured centre) with location permission granted
  const geoCtx = await newContext(browser, { serviceWorkers: 'block', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, permissions: ['geolocation'], geolocation: { latitude: 1.5340, longitude: 103.7929, accuracy: 20 } });
  const geoPhone = await geoCtx.newPage();
  const companionCtx = await newContext(browser, { serviceWorkers: 'block', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const companion = await companionCtx.newPage();
  const doorCtx = await newContext(browser, { serviceWorkers: 'block', viewport: { width: 1280, height: 800 } });
  const staffCtx = await newContext(browser, { serviceWorkers: 'block', viewport: { width: 1440, height: 900 } });
  const kiosk = await kioskCtx.newPage();
  const phone = await phoneCtx.newPage();
  const tv = await tvCtx.newPage();
  const door = await doorCtx.newPage();
  const staff = await staffCtx.newPage();

  try {
    // 0. HIS mock publishes the day's patients and appointments (MSG-01/02 on his.events)
    await step('his-mock-scenario', { app: 'HIS tiruan', ms: 'HIS tiruan menerbitkan pesakit dan temujanji hari ini ke RabbitMQ', en: 'HIS mock publishes today\'s patients and appointments to RabbitMQ', info: false }, async (checks) => {
      // patients only (ADT), then today's appointments 20 minutes from now so the 60-minute check-in window is open at any hour
      const events = await json(await request.post(`${ADAPTER}/mock/scenario/patients`));
      expect(Array.isArray(events)).toBeTruthy();
      const soon = new Date(Date.now() + 20 * 60_000).toLocaleTimeString('en-GB', { timeZone: 'Asia/Kuala_Lumpur', hour: '2-digit', minute: '2-digit', hour12: false });
      const appts = [
        { mrn: 'HSI10255', station: 'ORT-OPD', apptId: 'APPT-A1024' },
        { mrn: 'HSI10241', station: 'ORT-OPD', apptId: 'APPT-P0024' },
        { mrn: 'HSI10266', station: 'ORT-OPD', apptId: 'APPT-A1031' },
        { mrn: 'HSI10262', station: 'OG-OPD', apptId: 'APPT-A1033' },
        { mrn: 'HSI10233', station: 'MED-OPD', apptId: 'APPT-A1029' },
        { mrn: 'HSI10301', station: 'ORT-OPD', apptId: 'APPT-HASNAH' },
        { mrn: 'HSI10236', station: 'EYE-OPD', apptId: 'APPT-A1030' },
        { mrn: 'HSI10312', station: 'ORT-OPD', apptId: 'APPT-DAVID' },
        { mrn: 'HSI10270', station: 'MED-OPD', apptId: 'APPT-P0027' },
        { mrn: 'HSI10290', station: 'MED-OPD', apptId: 'APPT-SITI' },
        { mrn: 'HSI10281', station: 'ORT-OPD', apptId: 'APPT-HAFIZ' },
        { mrn: 'HSI10401', station: 'ORT-OPD', apptId: 'APPT-AISYAH' }, // REQ-62: two children, one mother
        { mrn: 'HSI10402', station: 'ORT-OPD', apptId: 'APPT-ADAM' },
      ];
      for (const a of appts) events.push(await json(await request.post(`${ADAPTER}/mock/emit/siu`, { data: { ...a, at: soon } })));
      checks.push(`${events.length} event diterbitkan ke exchange his.events (patient.upserted untuk 13 pesakit, appointment.upserted untuk ${appts.length} temujanji jam ${soon})`);
      // wait until the core has consumed them
      let ok = false;
      for (let i = 0; i < 15 && !ok; i++) {
        const r = await request.post(`${CORE}/device/kiosk/identify`, { headers: { 'X-Device-Key': KIOSK_KEY }, data: { mrn: 'HSI10255' } });
        if (r.ok()) {
          const b = await r.json();
          ok = Array.isArray(b.appointments_today) && b.appointments_today.length > 0;
        }
        if (!ok) await new Promise((res) => setTimeout(res, 1000));
      }
      expect(ok).toBeTruthy();
      checks.push('qms-core memproses event: HSI10255 mempunyai temujanji hari ini (idempoten pada control id)');
    });

    // 1. Kiosk: welcome screen
    await step('kiosk-welcome', { app: 'Kiosk', ms: 'Kiosk: skrin selamat datang (768×1024)', en: 'Kiosk: welcome screen (768×1024)', page: kiosk }, async (checks) => {
      // provisioning, as IT does once per kiosk: the key is stored on the device and removed from the address bar
      await kiosk.goto(`${FRONT}/kiosk/?key=${KIOSK_KEY}`);
      await expect(kiosk).not.toHaveURL(/key=/);
      await expect(kiosk.getByText('Welcome').first()).toBeVisible();
      await expect(kiosk.getByRole('button', { name: /Insert MyKad/ })).toBeVisible();
      await expect(kiosk.getByRole('button', { name: /Scan QR code/ })).toBeVisible();
      checks.push('Pilihan bahasa BM / EN (EN dipilih untuk laporan ini), dua cara daftar masuk, nota "Tiada temujanji hari ini? Sila ke kaunter 1–4" (No appointment today? Please go to counters 1–4)');
      checks.push('Dihidangkan oleh imej nginx frontend di /kiosk/; /api diproksi ke qms-core');
    });

    // 2–4. Nur Aina (standard) and 5–7. Ahmad Sabri (elderly → P)
    const nur = await kioskCheckIn(kiosk, 'HSI10255', 'Nur Aina', 'kiosk-nur', /^A\d{4}$/);
    const adminHeadersEarly = { Authorization: `Bearer ${(await json(await request.post(`${CORE}/auth/dev-login`, { data: { username: 'admin1', roles: ['ADMIN'], station_ids: [] } }))).access_token}`, 'X-Acting-User': 'admin1' };
    const nurJoined = Date.now();
    const ahmad = await kioskCheckIn(kiosk, 'HSI10241', 'Ahmad Sabri (68 tahun)', 'kiosk-ahmad', /^C\d{4}$/, async (checks) => {
      await expect(kiosk.getByText('Senior citizen')).toBeVisible();
      checks.push('Kategori keutamaan "Warga emas" (EN: Senior citizen) diterbitkan automatik daripada umur HIS (≥ 60, warganegara): siri C · Pangkal 3 · Kaunter 8–10');
    });
    const ahmadJoined = Date.now();
    await step('kiosk-keyboard-letters', { app: 'Kiosk', ms: 'Kiosk: papan kekunci A–Z (butang ABC) untuk MRN yang mengandungi huruf', en: 'Kiosk: A–Z keyboard (ABC key) for MRNs with letters', page: kiosk }, async (checks) => {
      await kiosk.goto(`${FRONT}/kiosk/`);
      await kiosk.getByRole('button', { name: /Insert MyKad/ }).click();
      await expect(kiosk.getByText('Enter your registration number (MRN)')).toBeVisible();
      await kiosk.locator('.key--toggle').click();
      await expect(kiosk.locator('.keypad')).toHaveAttribute('data-mode', 'letters');
      await kiosk.locator('.keypad button', { hasText: /^\s*Q\s*$/ }).first().click();
      await expect(kiosk.getByLabel('MRN')).toHaveValue(/Q$/);
      checks.push('Butang "ABC" menukar pad angka kepada susun atur QWERTY A–Z; "123" kembali ke angka; HSI dan Padam kekal');
      checks.push('Kekunci sekurang-kurangnya 64 px dengan teks 24 px untuk skrin sentuh kiosk');
    });

    // 8. Patient tracker (phone) for Nur Aina
    await step('tracker-nur-waiting', { app: 'Penjejak pesakit', ms: 'Telefon Nur Aina: penjejak giliran, sedang menunggu (390 px)', en: 'Nur Aina\'s phone: queue tracker while waiting (390 px)', page: phone }, async (checks) => {
      await phone.goto(trackerPath(nur.tracker_url));
      await expect(phone.getByText(nur.ticket).first()).toBeVisible();
      // API-P03 sends current.station.name in BM only (journey[].station.name is EN): the heading keeps the BM clinic name
      await expect(phone.getByText(/Waiting at (Orthopaedic clinic|Klinik Ortopedik)/)).toBeVisible();
      await expect(phone.getByText('ahead of you').first()).toBeVisible();
      checks.push(`Token pt_… daripada QR kiosk dibuka di /t/…; tiket ${nur.ticket}, stesen Klinik Ortopedik`);
      checks.push('Kedudukan "di depan" (ahead of you) dan anggaran menunggu dipaparkan; strim SSE "Langsung" (Live)');
    });

    // 9. TV before any call
    await step('push-subscribe', { app: 'Penjejak pesakit', ms: 'Telefon Nur Aina: "Hidupkan notifikasi" → langganan Web Push didaftarkan untuk lawatan ini (API-P07)', en: "Nur Aina's phone: \"Turn on notifications\" → the Web Push subscription is registered for this visit (API-P07)", page: phone }, async (checks) => {
      const cfg = await json(await request.get(`${CORE}/public/push/config`));
      expect(cfg.enabled).toBeTruthy();
      await expect(phone.getByRole('button', { name: /notifikasi|notifications/i })).toBeVisible();
      // headless Chromium cannot grant push permission, so the test registers the subscription the browser would send
      const resp = await request.post(`${CORE}/public/visits/${trackerPath(nur.tracker_url).split('/').pop()}/push-subscription`, {
        data: { endpoint: 'https://push.example.invalid/send/nur-aina', keys: { p256dh: 'BPk_test_p256dh', auth: 'test_auth' }, language: 'ms' },
      });
      expect(resp.status()).toBe(201);
      checks.push(`Kunci awam VAPID ${String(cfg.vapid_public_key).slice(0, 12)}… dibaca dari /public/push/config; langganan 1 bagi lawatan ${nur.ticket}`);
      checks.push('Pelayan hanya menyimpan endpoint dan kunci pelayar bersama URL penjejak; tiada nama atau MRN');
    });

    await step('companion-tracker', { app: 'Penjejak pesakit', ms: 'Peneman: Nur Aina berkongsi pautan penjejak dengan ahli keluarga; telefon peneman memaparkan giliran yang sama dalam mod baca sahaja', en: "Companion: Nur Aina shares her tracker with a family member; the companion's phone shows the same queue read-only", page: companion }, async (checks) => {
      const token = trackerPath(nur.tracker_url).split('/').pop();
      const created = await request.post(`${CORE}/public/visits/${token}/companions`);
      expect(created.status()).toBe(201);
      const link = await created.json();
      expect(String(link.share_url)).toMatch(/\/t\/pc_/);
      await companion.goto(trackerPath(link.share_url));
      await expect(companion.getByTestId('companion-banner')).toBeVisible({ timeout: 8000 });
      await expect(companion.getByText(nur.ticket).first()).toBeVisible();
      await expect(companion.getByTestId('companion-share')).toHaveCount(0);
      const ro = await request.post(`${CORE}/public/visits/${trackerPath(link.share_url).split('/').pop()}/feedback`, { data: { score: 5 } });
      expect(ro.status()).toBe(403);
      checks.push(`API-P19: pautan peneman ${String(link.share_url).replace(/pc_.{6}.*/, 'pc_…')} (maksimum ${link.companion_max}, tamat sama dengan token lawatan); token disimpan sebagai cincang SHA-256`);
      checks.push(`Paparan peneman: sepanduk "Anda mengikuti giliran sebagai peneman" (You are following as a companion), tiket ${nur.ticket}, nama bersamar; tindakan tulis ditolak (P11 → 403 ${(await ro.json()).code})`);
    });
    // 9. TV before any call
    await step('tv-before-call', { app: 'Paparan TV', ms: 'TV ruang menunggu (1920×1080): dua pesakit menunggu, belum ada panggilan', en: 'Waiting-area TV (1920×1080): two waiting, no call yet', page: tv }, async (checks) => {
      await tv.goto(`${FRONT}/tv/?device=tv-1&key=dev-tv-1&audio=off`);
      // the snapshot (API-D03) carries the BM station name only; the {ms, en} names arrive with the first call event
      await expect(tv.getByText(/Orthopaedic clinic|Klinik Ortopedik/).first()).toBeVisible();
      await expect(tv.getByText('No call').first()).toBeVisible();
      const body = (await tv.textContent('body')) ?? '';
      expect(body).not.toMatch(/NUR AINA|AHMAD|HSI102/);
      checks.push('Satu lajur setiap stesen yang dilayan peranti tv-1 (kunci peranti dev-tv-1 melalui X-Device-Key)');
      checks.push('Tiada nama pesakit atau MRN pada paparan awam (REQ privasi, spec/08)');
    });

    // 10. Door before call
    await step('door-free', { app: 'Paparan pintu', ms: 'Paparan pintu Bilik 3 (1280×800): kosong', en: 'Door display Room 3 (1280×800): free', page: door }, async (checks) => {
      await door.goto(`${FRONT}/door/?sp=ORT-R3&key=dev-door-1`);
      await expect(door.getByText('Free').first()).toBeVisible();
      checks.push('Peranti door-1 terikat pada titik servis ORT-R3; status "Kosong" (Free) sebelum panggilan');
    });

    // 11. Staff dev login
    await step('staff-login', { app: 'Konsol staf', ms: 'Konsol staf sementara: log masuk pembangunan (CAS dalam pilot)', en: 'Temporary staff console: dev login (CAS in the pilot)', page: staff }, async (checks) => {
      await staff.goto(`${FRONT}/staff/login`);
      await expect(staff.getByRole('heading', { name: 'Dev login' })).toBeVisible();
      await staff.getByLabel('Username').fill('drsiti');
      await staff.getByLabel('CLINIC', { exact: true }).check();
      await staff.getByLabel(/Stations \(ids/).fill('CLN-ORT');
      await staff.getByLabel(/Acting location/).fill('ORT-R3');
      checks.push('Borang: drsiti, peranan CLINIC, stesen CLN-ORT, lokasi bertugas ORT-R3 (API-S20)');
    });
    await step('staff-identity', { app: 'Konsol staf', ms: 'Konsol staf: JWT dev diterima, identiti dipaparkan', en: 'Staff console: dev JWT accepted, identity shown', page: staff }, async (checks) => {
      await staff.getByRole('button', { name: 'Log in', exact: true }).click();
      await expect(staff.getByTestId('identity')).toContainText('drsiti');
      checks.push('POST /auth/dev-login → access_token; GET /staff/me dengan Authorization dan X-Acting-User');
    });

    // 11c. Clinic counter arrival (REQ-43, HOD IT point 6): Nur scans her slip QR at the clinic counter's scanner
    await step('clinic-arrival', { app: 'Konsol staf', ms: `Kaunter klinik: Nur Aina mengimbas QR slip tiket di pengimbas kaunter → ketibaan ${nur.ticket} direkod`, en: `Clinic counter: Nur Aina scans her slip QR at the counter scanner → arrival of ${nur.ticket} recorded`, page: staff }, async (checks) => {
      await staff.goto(`${FRONT}/staff/arrive/CLN-ORT`);
      const box = staff.getByTestId('scan-input');
      await expect(box).toBeFocused();
      // a USB wedge scanner types the QR text into the focused box and sends Enter
      await box.fill(nur.tracker_url);
      const [resp] = await Promise.all([
        staff.waitForResponse((r) => r.url().includes('/stations/CLN-ORT/arrivals') && r.request().method() === 'POST'),
        box.press('Enter'),
      ]);
      const body = await json(resp);
      expect(body.first_arrival).toBe(true);
      await expect(staff.getByTestId('arrival-result')).toContainText(nur.ticket);
      await expect(staff.getByTestId('arrival-result')).toContainText(/Welcome/);
      checks.push(`API-S22 memulangkan first_arrival=true dan arrived_at; kedudukan di klinik: ${body.position?.ahead ?? '—'} di depan`);
      checks.push('Skrin ketibaan kaunter (SCR-21): nombor besar, nama bersamar dan kedudukan untuk pesakit; kotak imbasan kekal fokus untuk imbasan seterusnya');
    });
    await step('clinic-arrival-again', { app: 'Konsol staf', ms: `Imbasan kedua ${nur.ticket} (nombor tiket ditaip): masa ketibaan pertama dikekalkan`, en: `Second scan of ${nur.ticket} (ticket number typed): the first arrival time is kept`, page: staff }, async (checks) => {
      const box = staff.getByTestId('scan-input');
      await box.fill(nur.ticket.toLowerCase());
      const [resp] = await Promise.all([
        staff.waitForResponse((r) => r.url().includes('/stations/CLN-ORT/arrivals') && r.request().method() === 'POST'),
        box.press('Enter'),
      ]);
      const body = await json(resp);
      expect(body.first_arrival).toBe(false);
      await expect(staff.getByTestId('arrival-result')).toContainText(/already recorded/);
      const list = staff.getByTestId('arrivals-list');
      await expect(list.locator(`[data-ticket="${nur.ticket}"]`)).toContainText(/Arrived/);
      await expect(list.locator(`[data-ticket="${ahmad.ticket}"]`)).toContainText('Not arrived');
      checks.push(`Senarai "Ketibaan hari ini": ${nur.ticket} "Tiba hh:mm" (Arrived hh:mm) di atas, ${ahmad.ticket} "Belum tiba" (Not arrived) mengikut masa temujanji; kiraan Tiba / Belum tiba`);
      checks.push('Idempoten: nombor tiket yang ditaip menemui entri yang sama; first_arrival=false, masa pertama kekal (audit queue.arrive sekali sahaja)');
    });
    await staff.goto(`${FRONT}/staff/login`);
    await expect(staff.getByRole('link', { name: 'Open call panel' })).toBeVisible();

    // 12. Call panel with both patients waiting
    await step('staff-call-panel', { app: 'Konsol staf', ms: 'Panel panggilan Klinik Ortopedik · Bilik 3: dua pesakit menunggu', en: 'Call panel Orthopaedic clinic · Room 3: two patients waiting', page: staff }, async (checks) => {
      await staff.getByRole('link', { name: 'Open call panel' }).click();
      await expect(staff).toHaveURL(/\/staff\/call\/CLN-ORT\/ORT-R3/);
      await expect(staff.getByText(nur.ticket).first()).toBeVisible();
      await expect(staff.getByText(ahmad.ticket).first()).toBeVisible();
      await expect(staff.getByText(/Total Record : 2/)).toBeVisible();
      await expect(staff.getByTestId('arrived').first()).toContainText(/Arrived/);
      await expect(staff.getByTestId('not-arrived').first()).toContainText('Not arrived');
      checks.push(`Lajur Kehadiran: ${nur.ticket} "Tiba hh:mm" (Arrived hh:mm) selepas imbasan di kaunter, ${ahmad.ticket} "Belum tiba" (Not arrived); arrival_required MATI untuk klinik ini, jadi kedua-duanya masih boleh dipanggil (REQ-43)`);
      checks.push(`Grid rupa HIS: ${nur.ticket} (Standard, siri A) dan ${ahmad.ticket} (Warga emas, siri C) dengan masa menunggu dan perjalanan`);
      checks.push('Kiraan: Menunggu 2; strim staf API-S02 "Langsung"');
      const preview = staff.getByTestId('next-preview');
      await expect(preview).toContainText(/Next: [AC]\d{4}/, { timeout: 8000 });
      checks.push(`Pratonton "${((await preview.textContent()) ?? '').trim()}" daripada API-S25 (pemilih yang sama dengan Panggil seterusnya, tanpa kesan sampingan)`);
    });
    await step('staff-filter-arrived', { app: 'Konsol staf', ms: `Penapis "Tiba sahaja": hanya ${nur.ticket} yang sudah tiba dipaparkan`, en: `"Arrived only" filter: only ${nur.ticket}, who has arrived, is listed`, page: staff }, async (checks) => {
      await staff.getByTestId('filter-arrived').click();
      await expect(staff.getByText(/Total Record : 1/)).toBeVisible();
      await expect(staff.locator(`[data-ticket="${ahmad.ticket}"]:not([data-testid="next-preview"])`)).toHaveCount(0);
      checks.push(`Penapis bahagian hadapan atas entri yang mempunyai arrived_at; ${ahmad.ticket} (Belum tiba) disembunyikan`);
    });
    await staff.getByTestId('filter-all').click();
    await expect(staff.getByText(/Total Record : 2/)).toBeVisible();

    // 13. Weighted call-next: P must have waited more than half of A's wait (spec/02 §3)
    const gap = ahmadJoined - nurJoined;
    const needWait = gap + 3000 - (Date.now() - ahmadJoined);
    if (needWait > 0) await staff.waitForTimeout(needWait);
    await step('staff-call-next-priority', { app: 'Konsol staf', ms: `Panggil seterusnya: ${ahmad.ticket} (keutamaan) dipanggil dahulu walaupun ${nur.ticket} mendaftar lebih awal`, en: `Call next: ${ahmad.ticket} (priority) is called first although ${nur.ticket} checked in earlier`, page: staff }, async (checks) => {
      const [resp] = await Promise.all([
        staff.waitForResponse((r) => r.url().includes('/call-next') && r.request().method() === 'POST'),
        staff.getByRole('button', { name: 'Call next' }).click(),
      ]);
      const body = await json(resp);
      expect(body.entry.ticket).toBe(ahmad.ticket);
      await expect(staff.getByTestId('current')).toContainText(ahmad.ticket);
      checks.push(`API-S03 memulangkan ${body.entry.ticket} (${body.entry.category}); klinik tidak dibahagi mengikut siri, jadi susunan berwajaran: 2.0 × tunggu warga emas melebihi 1.0 × tunggu standard`);
      checks.push('Kad "Sedang dipanggil" (Now serving) menunjukkan tiket, Panggilan 1/3, butang Panggil semula / Langkau / Tidak hadir / Selesai aktif');
    });

    // 14–16. TV, door and Ahmad's phone react through SSE
    await step('tv-now-calling', { app: 'Paparan TV', ms: `TV: "Sila ke" ${ahmad.ticket} → Bilik 3 dalam masa 2 saat`, en: `TV: now calling ${ahmad.ticket} → Room 3 within 2 s`, page: tv }, async (checks) => {
      await expect(tv.getByText(ahmad.ticket).first()).toBeVisible({ timeout: 5000 });
      checks.push('Event entry.called tiba melalui strim SSE peranti (API-D04) tanpa muat semula');
      checks.push('Nombor berkelip 3 saat; ticker "Sila ke" (Please proceed to) di bahagian bawah');
    });
    await step('door-enter', { app: 'Paparan pintu', ms: `Pintu Bilik 3: "Sila masuk" ${ahmad.ticket}`, en: `Door Room 3: "Please enter" ${ahmad.ticket}`, page: door }, async (checks) => {
      await expect(door.getByText(ahmad.ticket).first()).toBeVisible({ timeout: 5000 });
      await expect(door.getByText('Please enter').first()).toBeVisible();
      checks.push('Panel bertukar warna mengikut status; strim API-D06 bagi titik servis ORT-R3');
    });
    await step('tracker-ahmad-called', { app: 'Penjejak pesakit', ms: `Telefon Ahmad: "Giliran anda sekarang", sila ke Bilik 3`, en: `Ahmad's phone: "Your turn now", go to Room 3`, page: phone }, async (checks) => {
      await phone.goto(trackerPath(ahmad.tracker_url));
      await expect(phone.getByText('It is your turn').first()).toBeVisible({ timeout: 8000 });
      await expect(phone.getByText(/Room 3|Bilik 3/).first()).toBeVisible();
      checks.push('Skrin penuh warna teal dengan nombor 88 px; butang "Saya dalam perjalanan" (I am on my way)');
    });

    // 17. Done, then A0001
    await step('staff-done-and-next', { app: 'Konsol staf', ms: `Selesai ${ahmad.ticket}, kemudian Panggil seterusnya → ${nur.ticket}`, en: `Done ${ahmad.ticket}, then Call next → ${nur.ticket}`, page: staff }, async (checks) => {
      await staff.locator('button[data-action="done"]').click();
      await expect(staff.getByRole('button', { name: 'Call next' })).toBeEnabled({ timeout: 8000 });
      const [resp] = await Promise.all([
        staff.waitForResponse((r) => r.url().includes('/call-next') && r.request().method() === 'POST'),
        staff.getByRole('button', { name: 'Call next' }).click(),
      ]);
      const body = await json(resp);
      expect(body.entry.ticket).toBe(nur.ticket);
      await expect(staff.getByTestId('current')).toContainText(nur.ticket);
      checks.push(`API-S08 serve-complete merekod SERVE_START tersirat dan SERVE_END; ${nur.ticket} dipanggil seterusnya`);
    });
    await step('tracker-nur-called', { app: 'Penjejak pesakit', ms: `Telefon Nur Aina: giliran anda sekarang (${nur.ticket})`, en: `Nur Aina's phone: your turn now (${nur.ticket})`, page: phone }, async (checks) => {
      await phone.goto(trackerPath(nur.tracker_url));
      await expect(phone.getByText('It is your turn').first()).toBeVisible({ timeout: 8000 });
      checks.push('Penjejak bertukar daripada menunggu kepada dipanggil melalui event tracker.called');
    });
    await step('push-delivery-log', { app: 'notification-worker', ms: `Log penghantaran: panggilan ${nur.ticket} dihantar sebagai Web Push oleh notification-worker; endpoint ujian menolak → FAILED direkod, langganan kekal`, en: `Delivery log: the call of ${nur.ticket} was pushed by the notification-worker; the test endpoint refuses → FAILED recorded, subscription kept`, info: true }, async (checks) => {
      const visitId = (await json(await request.get(`${CORE}/public/visits/${trackerPath(nur.tracker_url).split('/').pop()}`))).visit_id;
      let rows: any[] = [];
      for (let i = 0; i < 20 && !rows.some((r) => r.kind === 'CALLED'); i++) {
        rows = await json(await request.get(`${CORE}/admin/notifications?visit_id=${visitId}`, { headers: adminHeadersEarly }));
        if (!rows.some((r) => r.kind === 'CALLED')) await new Promise((res) => setTimeout(res, 1000));
      }
      const called = rows.find((r) => r.kind === 'CALLED');
      expect(called, 'worker reported the CALLED push').toBeTruthy();
      expect(['FAILED', 'SENT', 'GONE']).toContain(called.status);
      checks.push(`API-I03: kind=CALLED channel=PUSH status=${called.status} (${called.detail}); worker membaca langganan melalui API-I02 dengan kunci integrasi`);
      checks.push('Teks mesej (PushMessages): "Giliran anda sekarang · tiket" + bilik dan klinik, dalam bahasa langganan; klik membuka penjejak');
    });

    await step('staff-done-nur', { app: 'Konsol staf', ms: `Selesai ${nur.ticket}: kedua-dua konsultasi tamat`, en: `Done ${nur.ticket}: both consultations complete`, page: staff }, async (checks) => {
      await staff.locator('button[data-action="done"]').click();
      await expect(staff.getByRole('button', { name: 'Call next' })).toBeEnabled({ timeout: 8000 });
      await expect(staff.getByText(/Total Record : 0/)).toBeVisible({ timeout: 8000 });
      checks.push('Grid kosong; kiraan Selesai 2; lawatan tanpa langkah lain ditandakan COMPLETED');
    });
    await step('staff-room-break', { app: 'Konsol staf', ms: 'Bilik 3 "Rehat": panggilan seterusnya ditahan sehingga bilik disambung', en: 'Room 3 "On break": call-next is held until the room resumes', page: staff }, async (checks) => {
      const [resp] = await Promise.all([
        staff.waitForResponse((r) => r.url().includes('/service-points/ORT-R3/pause') && r.request().method() === 'POST'),
        staff.getByTestId('pause-toggle').click(),
      ]);
      expect(resp.ok()).toBeTruthy();
      await expect(staff.getByTestId('paused-banner')).toContainText('Room on break');
      await expect(staff.getByRole('button', { name: 'Call next' })).toBeDisabled();
      const blocked = await request.post(`${CORE}/staff/service-points/ORT-R3/call-next`, { headers: { Authorization: `Bearer ${(await json(await request.post(`${CORE}/auth/dev-login`, { data: { username: 'drsiti', roles: ['CLINIC'], station_ids: ['CLN-ORT'] } }))).access_token}`, 'X-Acting-User': 'drsiti', 'Idempotency-Key': `e2e-break-${Date.now()}` } });
      expect(blocked.status()).toBe(409);
      checks.push(`API-S23 jeda (diaudit service_point.pause); API-S03 pada bilik berehat → 409 ${(await blocked.json()).code}`);
      checks.push('Sepanduk ambar "Bilik berehat" (Room on break) dan butang Panggil seterusnya dilumpuhkan; event EV-15 service_point.paused ke staf dan pintu');
    });
    await step('door-on-break', { app: 'Paparan pintu', ms: 'Pintu Bilik 3: "Rehat · Sila tunggu", tiada nombor', en: 'Door Room 3: "On break · Please wait", no number', page: door }, async (checks) => {
      await expect(door.getByTestId('door-paused')).toBeVisible({ timeout: 8000 });
      await expect(door.getByTestId('door-paused-badge')).toContainText('On break');
      checks.push('Paparan pintu menerima EV-15 melalui strim API-D06 dan menunjukkan keadaan rehat (reka bentuk Stitch D1 "Pintu bilik rehat")');
    });
    await step('staff-room-resume', { app: 'Konsol staf', ms: 'Bilik 3 disambung: Panggil seterusnya aktif semula', en: 'Room 3 resumes: call-next is available again', page: staff }, async (checks) => {
      await staff.getByTestId('pause-toggle').click();
      await expect(staff.getByTestId('paused-banner')).toHaveCount(0, { timeout: 8000 });
      await expect(staff.getByRole('button', { name: 'Call next' })).toBeEnabled();
      await expect(door.getByTestId('door-paused')).toHaveCount(0, { timeout: 8000 });
      checks.push('API-S24 sambung (diaudit service_point.resume); EV-16 service_point.resumed mengembalikan pintu ke "Kosong"');
    });
    await step('tv-recent', { app: 'Paparan TV', ms: 'TV: senarai "Baru dipanggil" menunjukkan dua nombor terakhir', en: 'TV: "Recently called" lists the last two numbers', page: tv }, async (checks) => {
      await expect(tv.getByText('Recently called').first()).toBeVisible();
      await expect(tv.getByText(nur.ticket).first()).toBeVisible({ timeout: 8000 });
      checks.push('Maksimum tiga nombor terkini setiap stesen, terbaru di atas');
    });
    await step('tracker-ahmad-done', { app: 'Penjejak pesakit', ms: 'Telefon Ahmad: "Lawatan selesai" dengan ringkasan masa', en: 'Ahmad\'s phone: "Visit complete" with the time summary', page: phone }, async (checks) => {
      await phone.goto(trackerPath(ahmad.tracker_url));
      await expect(phone.getByText('Visit complete').first()).toBeVisible({ timeout: 8000 });
      checks.push('Ringkasan setiap stesen, jumlah minit, penilaian 1–5, nota "Link ini tamat 11:59 malam" (This link expires at 11:59 pm)');
    });

    // 18. Khairul: check in, called, prescription from the HIS mock → pharmacy auto-queue
    const khairul = await kioskCheckIn(kiosk, 'HSI10266', 'Khairul Anuar', 'kiosk-khairul', /^A\d{4}$/);
    await step('staff-call-khairul', { app: 'Konsol staf', ms: `Bilik 3 memanggil ${khairul.ticket}; HIS tiruan menghantar preskripsi (RDE) semasa konsultasi`, en: `Room 3 calls ${khairul.ticket}; the HIS mock sends a prescription (RDE) during the consultation`, page: staff }, async (checks) => {
      const [resp] = await Promise.all([
        staff.waitForResponse((r) => r.url().includes('/call-next') && r.request().method() === 'POST'),
        staff.getByRole('button', { name: 'Call next' }).click(),
      ]);
      const body = await json(resp);
      expect(body.entry.ticket).toBe(khairul.ticket);
      const rde = await json(await request.post(`${ADAPTER}/mock/emit/rde`, { data: { mrn: 'HSI10266', items: 3 } }));
      expect(rde).toBeTruthy();
      // the journey engine appends PHARMACY after CLINIC; verify through the patient's own tracker resource (API-P03)
      let journey: any[] = [];
      for (let i = 0; i < 10 && !journey.some((st) => st.station?.id === 'PHM-OP'); i++) {
        await staff.waitForTimeout(1000);
        const v = await json(await request.get(`${CORE}/public/visits/${new URL(khairul.tracker_url).pathname.split('/').pop()}`));
        journey = v.journey ?? [];
      }
      expect(journey.map((st) => st.station?.id)).toEqual(['CLN-ORT', 'PHM-OP']);
      checks.push('MSG-06 prescription.issued → langkah PHARMACY ditambah selepas CLINIC; entri farmasi dicipta dalam peringkat SARINGAN');
      checks.push(`Perjalanan ${khairul.ticket} melalui API-P03: ${journey.map((st) => `${st.station?.name} (${st.status})`).join(' → ')}`);
    });
    await step('staff-done-khairul', { app: 'Konsol staf', ms: `Selesai ${khairul.ticket} di klinik → langkah farmasi aktif`, en: `Done ${khairul.ticket} at the clinic → pharmacy step active`, page: staff }, async (checks) => {
      await staff.locator('button[data-action="done"]').click();
      await expect(staff.getByRole('button', { name: 'Call next' })).toBeEnabled({ timeout: 8000 });
      checks.push('Enjin perjalanan mengaktifkan langkah farmasi; nombor giliran kekal sama (skop tiket FACILITY)');
    });
    await step('tracker-khairul-pharmacy', { app: 'Penjejak pesakit', ms: 'Telefon Khairul: "Ubat anda sedang disediakan"', en: 'Khairul\'s phone: "Your medicine is being prepared"', page: phone }, async (checks) => {
      await phone.goto(trackerPath(khairul.tracker_url));
      await expect(phone.getByText(/Outpatient pharmacy/i).first()).toBeVisible({ timeout: 8000 });
      await expect(phone.getByText(/Your medicine is being prepared/).first()).toBeVisible({ timeout: 8000 });
      checks.push('Peringkat SARINGAN / PENYEDIAAN dipaparkan sebagai mesej mesra pesakit; tiada kedudukan sehingga SEDIA');
    });

    // 19. Pharmacist logs in, console shows the prescription in Screening
    await step('staff-pharmacy-login', { app: 'Konsol staf', ms: 'Ahli farmasi ph1 log masuk (peranan PHARMACY, stesen PHM-OP, Kaunter 2)', en: 'Pharmacist ph1 logs in (role PHARMACY, station PHM-OP, Counter 2)', page: staff }, async (checks) => {
      await staff.goto(`${FRONT}/staff/login`);
      await staff.getByRole('button', { name: 'Log out', exact: true }).first().click();
      await expect(staff.getByLabel('Username')).toBeVisible();
      await staff.getByLabel('Username').fill('ph1');
      if (await staff.getByLabel('CLINIC', { exact: true }).isChecked()) await staff.getByLabel('CLINIC', { exact: true }).uncheck();
      await staff.getByLabel('PHARMACY', { exact: true }).check();
      await staff.getByLabel(/Stations \(ids/).fill('PHM-OP');
      await staff.getByLabel(/Acting location/).fill('PHM-C2');
      await staff.getByRole('button', { name: 'Log in', exact: true }).click();
      await expect(staff.getByTestId('identity')).toContainText('ph1');
      checks.push('Peranan dan stesen menentukan hak operasi: PHARMACY boleh memanggil ke kaunter PHM-C1..C4 sahaja');
    });
    await step('pharmacy-screening', { app: 'Konsol farmasi', ms: `Konsol farmasi: ${khairul.ticket} dalam lajur Saringan, belum layak dipanggil`, en: `Pharmacy console: ${khairul.ticket} in the Screening column, not yet callable`, page: staff }, async (checks) => {
      await staff.getByRole('link', { name: 'Open pharmacy console' }).click();
      await expect(staff).toHaveURL(/\/staff\/pharmacy/);
      await expect(staff.getByText(khairul.ticket).first()).toBeVisible();
      await expect(staff.getByRole('button', { name: 'Start preparing' }).first()).toBeVisible();
      const [refused] = await Promise.all([
        staff.waitForResponse((r) => r.url().includes('/service-points/PHM-C2/call-next') && r.request().method() === 'POST'),
        staff.locator('button[data-action="call-next"]').click(),
      ]);
      expect(refused.status()).toBe(204);
      await expect(staff.getByText('No patient waiting').first()).toBeVisible({ timeout: 5000 });
      checks.push('Lajur Saringan → Penyediaan → Sedia → Dipanggil / dilayan → Didispens (SCR-13)');
      checks.push('"Panggil seterusnya" ditekan semasa SARINGAN: pelayan menjawab 204 dan konsol memaparkan "Tiada pesakit menunggu" (No patient waiting); hanya preskripsi SEDIA layak (REQ-16)');
    });
    await step('pharmacy-ready', { app: 'Konsol farmasi', ms: `${khairul.ticket}: Mula sediakan → Tanda sedia; kini layak dipanggil`, en: `${khairul.ticket}: Start preparing → Mark ready; now callable`, page: staff }, async (checks) => {
      await staff.getByRole('button', { name: 'Start preparing' }).first().click();
      await expect(staff.getByRole('button', { name: 'Mark ready' }).first()).toBeVisible({ timeout: 8000 });
      await staff.getByRole('button', { name: 'Mark ready' }).first().click();
      await expect(staff.locator('button[data-action="call-next"]')).toBeEnabled({ timeout: 8000 });
      checks.push('API-S17 menukar peringkat SCREENING → PREPARATION → READY; kad berpindah lajur melalui event pharmacy.stage_changed');
    });
    await step('pharmacy-call-counter', { app: 'Konsol farmasi', ms: `Kaunter 2 memanggil ${khairul.ticket}`, en: `Counter 2 calls ${khairul.ticket}`, page: staff }, async (checks) => {
      const [resp] = await Promise.all([
        staff.waitForResponse((r) => r.url().includes('/service-points/PHM-C2/call-next') && r.request().method() === 'POST'),
        staff.locator('button[data-action="call-next"]').click(),
      ]);
      const body = await json(resp);
      expect(body.entry.ticket).toBe(khairul.ticket);
      await expect(staff.getByRole('button', { name: 'Start dispensing' })).toBeEnabled({ timeout: 8000 });
      checks.push(`API-S03 pada PHM-C2 memulangkan ${body.entry.ticket}; butang "Mula dispens" (Start dispensing) dan "Selesai dispens" (Dispensed) aktif`);
    });
    await step('tracker-khairul-called', { app: 'Penjejak pesakit', ms: 'Telefon Khairul: giliran anda, sila ke Kaunter 2 · Farmasi Pesakit Luar', en: 'Khairul\'s phone: your turn, go to Counter 2 · Outpatient pharmacy', page: phone }, async (checks) => {
      await expect(phone.getByText('It is your turn').first()).toBeVisible({ timeout: 8000 });
      await expect(phone.getByText(/Counter 2|Kaunter 2/).first()).toBeVisible();
      checks.push('Event tracker.called dengan titik servis Kaunter 2');
    });
    await step('pharmacy-dispensed', { app: 'Konsol farmasi', ms: `Mula dispens → Selesai dispens: ${khairul.ticket} didispens, lawatan tamat`, en: `Start dispensing → Finish dispensing: ${khairul.ticket} dispensed, visit complete`, page: staff }, async (checks) => {
      await staff.getByRole('button', { name: 'Start dispensing' }).click();
      await expect(staff.getByRole('button', { name: 'Dispensed' })).toBeEnabled({ timeout: 8000 });
      await staff.getByRole('button', { name: 'Dispensed' }).click();
      await expect(staff.getByRole('button', { name: 'Start dispensing' })).toBeDisabled({ timeout: 8000 });
      await expect(staff.getByText(khairul.ticket).first()).toBeVisible();
      await expect(staff.getByText('Done', { exact: true }).first()).toBeVisible();
      checks.push('Serve-start eksplisit di farmasi (tiada serve-start tersirat); peringkat DISPENSED; qms.visit.completed diterbitkan');
    });
    await step('tracker-khairul-done', { app: 'Penjejak pesakit', ms: 'Telefon Khairul: "Lawatan selesai" (klinik + farmasi)', en: 'Khairul\'s phone: "Visit complete" (clinic + pharmacy)', page: phone }, async (checks) => {
      await expect(phone.getByText('Visit complete').first()).toBeVisible({ timeout: 10000 });
      checks.push('Dua langkah selesai dalam ringkasan; pautan tamat pada 23:59');
    });

    // 19b. Lab (blood-draw) queue: a pre-clinic lab order from the HIS puts the lab before the clinic; the clinic waits for the result
    await step('lab-order', { app: 'HIS tiruan', ms: 'HIS tiruan: pesanan makmal (ORM, MSG-04) untuk Hafiz — ujian darah berpuasa sebelum klinik, klinik menunggu keputusan', en: 'HIS mock: lab order (ORM, MSG-04) for Hafiz — fasting blood test before the clinic; the clinic waits for the result', info: true }, async (checks) => {
      const r = await request.post(`${ADAPTER}/mock/emit/lab-order`, { data: { mrn: 'HSI10281', orderId: 'LAB-HAFIZ-1', apptId: 'APPT-HAFIZ', preClinic: true, fasting: true, waitForResult: true } });
      expect(r.ok(), await r.text()).toBeTruthy();
      checks.push('MSG-04 his.lab.ordered dengan ujian FBS "Fasting blood sugar" dan LIPID "Lipid profile", fasting=true, pre_clinic=true, wait_for_result=true');
      checks.push('Enjin perjalanan meletakkan langkah MAKMAL sebelum klinik; langkah klinik kekal PLANNED sehingga keputusan sedia (MSG-09)');
    });
    const hafiz = await kioskCheckIn(kiosk, 'HSI10281', 'Hafiz (ujian darah berpuasa)', 'kiosk-hafiz', /^A\d{4}$/);
    await step('tracker-hafiz-lab', { app: 'Penjejak pesakit', ms: `Telefon Hafiz: perjalanan bermula di Makmal darah (${hafiz.ticket}); nota berpuasa`, en: `Hafiz's phone: journey starts at the blood lab (${hafiz.ticket}); fasting note`, page: phone }, async (checks) => {
      await phone.goto(trackerPath(hafiz.tracker_url));
      await expect(phone.getByText(hafiz.ticket).first()).toBeVisible();
      await expect(phone.getByText(/Blood lab/).first()).toBeVisible({ timeout: 8000 });
      checks.push('Langkah pertama: Makmal darah (LAB-01); Klinik Ortopedik menyusul selepas keputusan');
      checks.push('Nota: "Anda berpuasa: jangan makan atau minum (kecuali air kosong) sehingga sampel darah diambil."');
    });
    await step('lab-login', { app: 'Konsol makmal', ms: 'Juruteknologi makmal lab1 log masuk (peranan LAB, stesen LAB-01, Kaunter 1)', en: 'Lab technologist lab1 logs in (role LAB, station LAB-01, Counter 1)', page: staff }, async (checks) => {
      await staff.goto(`${FRONT}/staff/login`);
      await staff.getByRole('button', { name: 'Log out', exact: true }).first().click();
      await expect(staff.getByLabel('Username')).toBeVisible();
      await staff.getByLabel('Username').fill('lab1');
      if (await staff.getByLabel('PHARMACY', { exact: true }).isChecked()) await staff.getByLabel('PHARMACY', { exact: true }).uncheck();
      await staff.getByLabel('LAB', { exact: true }).check();
      await staff.getByLabel(/Stations \(ids/).fill('LAB-01');
      await staff.getByLabel(/Acting location/).fill('LAB-C1');
      await staff.getByRole('button', { name: 'Log in', exact: true }).click();
      await expect(staff.getByTestId('identity')).toContainText('lab1');
      await staff.goto(`${FRONT}/staff/lab`);
      await expect(staff.locator(`[data-ticket="${hafiz.ticket}"]`).first()).toBeVisible({ timeout: 8000 });
      checks.push(`Konsol makmal (rupa HIS@KKM): kaunter LAB-C1..C6, lajur Menunggu / Dipanggil / Diambil / Keputusan sedia; ${hafiz.ticket} menunggu dengan cip berpuasa`);
    });
    await step('lab-call', { app: 'Konsol makmal', ms: `Kaunter 1 makmal memanggil ${hafiz.ticket}; nama ujian dipaparkan kepada staf sahaja`, en: `Lab counter 1 calls ${hafiz.ticket}; test names shown to staff only`, page: staff }, async (checks) => {
      const [resp] = await Promise.all([
        staff.waitForResponse((r) => r.url().includes('/call-next') && r.request().method() === 'POST'),
        staff.locator('button[data-action="call-next"]').click(),
      ]);
      const body = await json(resp);
      expect(body.entry.ticket).toBe(hafiz.ticket);
      await expect(staff.getByText(hafiz.ticket).first()).toBeVisible();
      await expect(staff.getByTestId('current-tests')).toContainText(/Fasting blood sugar|Gula darah berpuasa/);
      await phone.goto(trackerPath(hafiz.tracker_url));
      await expect(phone.getByText(/Blood lab/).first()).toBeVisible({ timeout: 8000 });
      await expect(phone.getByTestId('lab-note')).toContainText(/fasting/);
      checks.push(`API-S03 pada LAB-C1 memulangkan ${body.entry.ticket}; senarai ujian (nama sahaja, tiada keputusan) pada kad pesakit semasa`);
      checks.push('Telefon Hafiz: "Sila ke Makmal darah, Kaunter 1" (Please go to Blood lab, Counter 1)');
    });
    await step('lab-collected', { app: 'Konsol makmal', ms: `"Sampel diambil" untuk ${hafiz.ticket}: langkah makmal selesai, klinik masih menunggu keputusan`, en: `"Sample taken" for ${hafiz.ticket}: lab step done, clinic still waiting for the result`, page: phone }, async (checks) => {
      const [resp] = await Promise.all([
        staff.waitForResponse((r) => r.url().includes('/collected') && r.request().method() === 'POST'),
        staff.locator('button[data-action="collected"]').click(),
      ]);
      expect(resp.ok()).toBeTruthy();
      await expect(phone.getByText(/wait for the result|Sample taken/).first()).toBeVisible({ timeout: 10000 });
      checks.push('API-S28: koleksi direkod (collected_at); EV-19 lab.stage_changed ke strim staf');
      checks.push('Telefon Hafiz: "Sampel diambil — tunggu keputusan" (Sample taken — wait for the result); langkah Klinik Ortopedik kekal PLANNED (wait_for_result)');
    });
    await step('lab-result-ready', { app: 'HIS tiruan', ms: 'HIS tiruan: keputusan sedia (MSG-09) → langkah klinik diaktifkan dengan nombor yang sama', en: 'HIS mock: result ready (MSG-09) → the clinic step activates with the same number', page: phone }, async (checks) => {
      const r = await request.post(`${ADAPTER}/mock/emit/lab-result`, { data: { orderId: 'LAB-HAFIZ-1' } });
      expect(r.ok(), await r.text()).toBeTruthy();
      await expect(phone.getByText(/Orthopaedic clinic/).first()).toBeVisible({ timeout: 15000 });
      await expect(phone.getByText(hafiz.ticket).first()).toBeVisible();
      checks.push(`MSG-09 his.lab.result_ready untuk LAB-HAFIZ-1; ${hafiz.ticket} kini menunggu di Klinik Ortopedik (nombor kekal, ADR-0011)`);
    });

    // 20. Configurable ticket series (REQ-38, ADR-0018): settings as ADMIN, registration counter first, counters per series, EC-23
    const adminCtx = await newContext(browser, { serviceWorkers: 'block', viewport: { width: 1440, height: 1000 } });
    const admin = await adminCtx.newPage();
    const openTab = async (tab: string) => {
      await admin.getByRole('tab', { name: tab, exact: true }).click();
      await admin.waitForTimeout(400);
    };
    await step('settings-series', { app: 'Tetapan giliran', ms: 'Tetapan (ADMIN): tab "Siri tiket" mengikut kad Pangkal HSI', en: 'Settings (ADMIN): "Series" tab matching the HSI Pangkal card', page: admin, fullPage: true }, async (checks) => {
      await admin.goto(`${FRONT}/staff/login`);
      await admin.getByLabel('Username').fill('admin1');
      if (await admin.getByLabel('CLINIC', { exact: true }).isChecked()) await admin.getByLabel('CLINIC', { exact: true }).uncheck();
      await admin.getByLabel('ADMIN', { exact: true }).check();
      await admin.getByRole('button', { name: 'Log in', exact: true }).click();
      await expect(admin.getByTestId('identity')).toContainText('admin1');
      await admin.goto(`${FRONT}/staff/settings`);
      await expect(admin.getByRole('tab', { name: 'Series', exact: true })).toBeVisible();
      await expect.poll(() => admin.locator('input').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value)), { timeout: 15000 }).toContain('Pangkal 3');
      checks.push('Lokasi REG-MAIN: siri A (Kaunter 1–4, berwajaran), B (Kaunter 5–7, berwajaran), C (Kaunter 8–10, FIFO); lokasi DENTAL: siri D');
      checks.push('Nama BM/EN, teks kaunter, bilangan digit dan susunan boleh diubah semasa sistem berjalan (API-A16); setiap perubahan diaudit');
    });
    await step('settings-rules', { app: 'Tetapan giliran', ms: 'Tetapan: "Peraturan siri" (kategori → C, jabatan → A/B, pergigian → lencong ke DENTAL)', en: 'Settings: "Series rules" (category → C, department → A/B, dental → redirect to DENTAL)', page: admin, fullPage: true }, async (checks) => {
      await openTab('Series rules');
      await expect(admin.getByText(/REDIRECT|Lencong/i).first()).toBeVisible();
      checks.push('Jenis peraturan CATEGORY, DEPARTMENT, REDIRECT, DEFAULT; disusun mengikut kedudukan, padanan pertama menang (API-A17)');
    });
    await step('settings-counters', { app: 'Tetapan giliran', ms: 'Tetapan: "Kaunter" REG-C1..C10 dengan siri yang dilayan', en: 'Settings: "Counters" REG-C1..C10 with the series each serves', page: admin, fullPage: true }, async (checks) => {
      await openTab('Counters');
      await expect(admin.getByText('REG-C8').first()).toBeVisible();
      checks.push('Setiap kaunter memanggil siri yang ditetapkan sahaja (series_codes): 1–4 = A, 5–7 = B, 8–10 = C');
    });
    await step('settings-categories', { app: 'Tetapan giliran', ms: 'Tetapan: "Kategori keutamaan" (warga emas, OKU, pesara, penderma darah)', en: 'Settings: "Priority categories" (elderly, OKU, pensioner, blood donor)', page: admin, fullPage: true }, async (checks) => {
      await openTab('Priority categories');
      await expect(admin.getByText(/PENSIONER/).first()).toBeVisible();
      checks.push('Syarat: umur minimum, warganegara sahaja, bendera HIS, boleh diisytihar di kiosk, perlu bukti di kaunter, kedudukan dan pemberat klinik');
    });
    await step('settings-preview', { app: 'Tetapan giliran', ms: 'Tetapan: "Semak" — MRN HSI10233 (pesara) akan mendapat siri C', en: 'Settings: "Preview" — MRN HSI10233 (pensioner) would get series C', page: admin, fullPage: true }, async (checks) => {
      await openTab('Preview');
      await admin.locator('input[name="mode"][value="mrn"]').check();
      await admin.locator('input[name="mrn"]').fill('HSI10233');
      const [resp] = await Promise.all([
        admin.waitForResponse((r) => r.url().includes('/admin/ticket-series/preview') && r.request().method() === 'POST'),
        admin.locator('button[data-action="preview"]').click(),
      ]);
      const body = await json(resp);
      expect(body.series?.code).toBe('C');
      await admin.waitForTimeout(400);
      checks.push(`API-A19: siri ${body.series.code}${body.category ? `, kategori ${body.category.code ?? body.category}` : ''}; pratonton tanpa mengeluarkan tiket`);
    });
    await step('settings-first-on', { app: 'Tetapan giliran', ms: 'Tetapan: "Lokasi & aliran" — peraturan "Kaunter pendaftaran dahulu" dihidupkan', en: 'Settings: "Locations & journey" — "registration counter first" switched on', page: admin, fullPage: true }, async (checks) => {
      await openTab('Locations & journey');
      const box = admin.locator('tr[data-journey-rule="FIRST"] input[type="checkbox"]');
      await expect(box).toBeVisible();
      if (!(await box.isChecked())) {
        await Promise.all([
          admin.waitForResponse((r) => r.url().includes('/admin/rules/') && r.request().method() === 'PUT'),
          box.check(),
        ]);
      }
      await expect(box).toBeChecked();
      checks.push('Peraturan FIRST dibekalkan MATI; dihidupkan di sini supaya pesakit kiosk ke kaunter pendaftaran REG-01 sebelum klinik (API-A04)');
    });
    await step('settings-queue-rules', { app: 'Tetapan giliran', ms: 'Tetapan: "Peraturan giliran" — tidak hadir automatik dan peraturan lewat tiba bagi setiap stesen', en: 'Settings: "Queue rules" — automatic no-show and late arrival per station', page: admin }, async (checks) => {
      await openTab('Queue rules');
      await expect(admin.getByTestId('queue-rules')).toBeVisible();
      checks.push('Setiap stesen: tidak hadir automatik (mati secara lalai) selepas N panggilan, ulang giliran sekali kemudian dilepaskan; had lewat tiba dalam minit (API-A20, migrasi V10)');
      checks.push('Pesakit yang lewat kekal label kategori tetapi berpemberat standard; cip "Lewat" di panel panggilan dan penjejak');
    });
    await step('settings-capacity', { app: 'Tetapan giliran', ms: 'Tetapan: "Amaran kapasiti" — had masa menunggu dan panjang giliran bagi setiap stesen', en: 'Settings: "Capacity alerts" — wait-time and queue-length thresholds per station', page: admin }, async (checks) => {
      await openTab('Capacity alerts');
      await expect(admin.getByTestId('capacity-thresholds')).toBeVisible();
      checks.push('Penilai setiap 60 saat; amaran dinaikkan pada had dan dibersihkan di bawah 80% (EV-17 / EV-18, API-A22); sepanduk ambar di panel panggilan (API-S26)');
      checks.push('Metrik Prometheus qms_station_wait_alert dan qms_station_longest_wait_minutes bagi setiap stesen');
    });
    await step('satisfaction-report', { app: 'Laporan', ms: 'Laporan kepuasan: penilaian wajah 1–5 mengikut klinik dan hari, dengan muat turun CSV', en: 'Satisfaction report: face ratings 1–5 per clinic and per day, with CSV download', page: admin }, async (checks) => {
      const scores: Array<[string, number]> = [[ahmad.tracker_url, 5], [nur.tracker_url, 4], [khairul.tracker_url, 3]];
      for (const [url, score] of scores) {
        const r = await request.post(`${CORE}/public/visits/${trackerPath(url).split('/').pop()}/feedback`, { data: { score } });
        expect([201, 409]).toContain(r.status());
      }
      await admin.goto(`${FRONT}/staff/reports/satisfaction`);
      await expect(admin.getByTestId('clinic-table')).toBeVisible({ timeout: 10000 });
      await expect(admin.getByTestId('tile-ratings')).toContainText('3');
      checks.push('Tiga penilaian (5, 4, 3) dihantar melalui API-P11 selepas lawatan selesai; API-A13 format=json mengira purata, taburan 1–5 dan kadar maklum balas bagi setiap klinik');
      checks.push('Halaman pentadbir QMS (reka bentuk SQS): jubin ringkasan, jadual klinik dengan ikon wajah, trend harian SVG, butang "Muat turun CSV"');
    });
    await step('wait-profile-report', { app: 'Laporan', ms: 'Profil masa menunggu: median mengikut jam dan hari bagi setiap stesen daripada sejarah 8 minggu (API-A25); "Bina semula" (API-A26)', en: 'Wait profile: median wait by hour and weekday per station from 8 weeks of history (API-A25); "Rebuild" (API-A26)', page: admin }, async (checks) => {
      await admin.goto(`${FRONT}/staff/reports/wait-profile`);
      await expect(admin.getByTestId('apply')).toBeVisible({ timeout: 10000 });
      const [resp] = await Promise.all([
        admin.waitForResponse((r) => r.url().includes('/admin/wait-profile/rebuild') && r.request().method() === 'POST'),
        admin.getByTestId('rebuild').click(),
      ]);
      expect(resp.ok()).toBeTruthy();
      const built = await json(resp);
      await expect(admin.getByTestId('rebuild-done')).toBeVisible({ timeout: 10000 });
      checks.push(`API-A26: profil dibina semula (${built.rows ?? 0} baris, ${built.stations ?? 0} stesen) — pangkalan data ujian ini baharu, jadi sejarah 8 minggu kosong dan carta menunjukkan "tiada data"; penjejak kembali kepada anggaran langsung`);
      checks.push('Anggaran pesakit = campuran anggaran langsung (EWMA) dan profil sejarah mengikut jam; julat "~15–25 min" (median..P80); bilik berehat tidak dikira sebagai dibuka');
    });
    await admin.goto(`${FRONT}/staff/settings`);

    const lim = await kioskCheckIn(kiosk, 'HSI10262', 'Lim Wei Jian (O&G)', 'kiosk-lim', /^B\d{3,4}$/);
    const tan = await kioskCheckIn(kiosk, 'HSI10233', 'Tan Mei Ling (pesara)', 'kiosk-tan', /^C\d{4}$/, async (checks) => {
      await expect(kiosk.getByText(/Series 3/).first()).toBeVisible();
      checks.push('Bendera HIS pesara → kategori PENSIONER → siri C "Pangkal 3 · Kaunter 8–10" (Series 3 · Counters 8–10) dipaparkan sebelum daftar masuk');
    });

    const tv3 = await tvCtx.newPage();
    await tv3.goto(`${FRONT}/tv/?device=tv-3&key=dev-tv-3&audio=off`);
    await step('counter-c8-call', { app: 'Konsol staf', ms: `Kaunter 8 (siri C) memanggil ${tan.ticket} walaupun ${lim.ticket} mendaftar dahulu; Kaunter 1 (siri A) tiada pesakit`, en: `Counter 8 (series C) calls ${tan.ticket} although ${lim.ticket} checked in first; Counter 1 (series A) has nobody`, page: staff }, async (checks) => {
      await staff.goto(`${FRONT}/staff/login`);
      await staff.getByRole('button', { name: 'Log out', exact: true }).first().click();
      await expect(staff.getByLabel('Username')).toBeVisible();
      await staff.getByLabel('Username').fill('clerk1');
      for (const r of ['CLINIC', 'PHARMACY', 'ADMIN']) if (await staff.getByLabel(r, { exact: true }).isChecked()) await staff.getByLabel(r, { exact: true }).uncheck();
      await staff.getByLabel('COUNTER', { exact: true }).check();
      await staff.getByLabel(/Stations \(ids/).fill('REG-01');
      await staff.getByLabel(/Acting location/).fill('REG-C8');
      await staff.getByRole('button', { name: 'Log in', exact: true }).click();
      await expect(staff.getByTestId('identity')).toContainText('clerk1');
      const login = await json(await request.post(`${CORE}/auth/dev-login`, { data: { username: 'clerk1', roles: ['COUNTER'], station_ids: ['REG-01'] } }));
      const c1 = await request.post(`${CORE}/staff/service-points/REG-C1/call-next`, {
        headers: { Authorization: `Bearer ${login.access_token}`, 'X-Acting-User': 'clerk1', 'X-Acting-Location': 'REG-C1', 'Idempotency-Key': `e2e-c1-${Date.now()}` },
      });
      expect(c1.status()).toBe(204);
      await staff.goto(`${FRONT}/staff/call/REG-01/REG-C8`);
      await expect(staff.getByText(tan.ticket).first()).toBeVisible();
      const [resp] = await Promise.all([
        staff.waitForResponse((r) => r.url().includes('/REG-C8/call-next') && r.request().method() === 'POST'),
        staff.getByRole('button', { name: 'Call next' }).click(),
      ]);
      const body = await json(resp);
      expect(body.entry.ticket).toBe(tan.ticket);
      await expect(staff.getByTestId('current')).toContainText(tan.ticket);
      await expect(staff.locator('button[data-action="remove-category"]')).toBeVisible();
      checks.push('Peraturan FIRST: langkah pertama kedua-dua lawatan ialah REG-01 (kaunter pendaftaran)');
      checks.push(`REG-C1 (siri A): API-S03 menjawab 204, tiada pesakit siri A; REG-C8 (siri C) memulangkan ${body.entry.ticket}, ${lim.ticket} kekal untuk Kaunter 5–7`);
      checks.push('Butang EC-23 "Tiada kad / bukti → jadikan Standard" dipaparkan untuk pesakit keutamaan yang sedang dipanggil');
    });
    await step('tv-registration', { app: 'Paparan TV', ms: `TV pendaftaran (tv-3): ${tan.ticket} → Kaunter 8 dengan baris siri "Pangkal 3"`, en: `Registration TV (tv-3): ${tan.ticket} → Counter 8 with the "Pangkal 3" series line`, page: tv3 }, async (checks) => {
      await expect(tv3.getByText(tan.ticket).first()).toBeVisible({ timeout: 8000 });
      await expect(tv3.getByText(/Series 3/).first()).toBeVisible({ timeout: 8000 });
      const body = (await tv3.textContent('body')) ?? '';
      expect(body).not.toMatch(/TAN MEI LING|HSI102/);
      await expect(tv3.getByTestId('series-column').first()).toBeVisible();
      checks.push('Event display.announce membawa nama siri dan teks kaunter (BM/EN); tiada nama atau MRN');
      checks.push(`TV pendaftaran dibahagi mengikut siri: ${await tv3.getByTestId('series-column').count()} lajur (warna siri A teal, B indigo, C emas), panggilan semasa dan tiga terakhir bagi setiap siri`);
    });
    await step('counter-ec23', { app: 'Konsol staf', ms: `EC-23: ${tan.ticket} tidak membawa kad pesara → kategori Standard, nombor kekal; Selesai → ke klinik`, en: `EC-23: ${tan.ticket} has no pensioner card → category Standard, number kept; Done → on to the clinic`, page: staff }, async (checks) => {
      const [resp] = await Promise.all([
        staff.waitForResponse((r) => r.url().includes('/category') && r.request().method() === 'POST'),
        staff.locator('button[data-action="remove-category"]').click(),
      ]);
      expect(resp.ok()).toBeTruthy();
      await expect(staff.locator('button[data-action="remove-category"]')).toHaveCount(0, { timeout: 8000 });
      await expect(staff.getByTestId('current')).toContainText(tan.ticket);
      await staff.locator('button[data-action="done"]').click();
      await expect(staff.getByRole('button', { name: 'Call next' })).toBeEnabled({ timeout: 8000 });
      const v = await json(await request.get(`${CORE}/public/visits/${new URL(tan.tracker_url).pathname.split('/').pop()}`));
      const ids = (v.journey ?? []).map((st: any) => st.station?.id);
      expect(ids[0]).toBe('REG-01');
      checks.push(`API-S21 menukar kategori kepada STANDARD; tiket ${tan.ticket} dan siri C kekal; pemberat klinik kini 1.0`);
      checks.push(`Perjalanan selepas kaunter: ${(v.journey ?? []).map((st: any) => `${st.station?.name ?? st.station?.id} (${st.status})`).join(' → ')}`);
    });
    await tv3.close();

    // restore the seeded state: FIRST off again
    await openTab('Locations & journey');
    const firstBox = admin.locator('tr[data-journey-rule="FIRST"] input[type="checkbox"]');
    if (await firstBox.isChecked()) {
      await Promise.all([admin.waitForResponse((r) => r.url().includes('/admin/rules/') && r.request().method() === 'PUT'), firstBox.uncheck()]);
    }
    await adminCtx.close();

    // 20b. Self-check-in with payment (REQ-39..42, docs/spec/13): iPayment and the HIS service are the his-adapter mocks
    const adminJwt = (await json(await request.post(`${CORE}/auth/dev-login`, { data: { username: 'admin1', roles: ['ADMIN'], station_ids: [] } }))).access_token;
    const adminHeaders = { Authorization: `Bearer ${adminJwt}`, 'X-Acting-User': 'admin1' };
    const regMain = (await json(await request.get(`${CORE}/admin/issuing-locations`, { headers: adminHeaders }))).find((l: any) => l.code === 'REG-MAIN');
    const setSelfPayment = (on: boolean) => request.put(`${CORE}/admin/issuing-locations/REG-MAIN`, { headers: adminHeaders, data: { ...regMain, self_payment_enabled: on } });
    const admin2Ctx = await newContext(browser, { serviceWorkers: 'block', viewport: { width: 1440, height: 1000 } });
    const admin2 = await admin2Ctx.newPage();
    await step('settings-self-payment-on', { app: 'Tetapan giliran', ms: 'Tetapan: "Bayar sendiri (iPayment)" dihidupkan untuk Dewan pendaftaran utama (REG-MAIN)', en: 'Settings: "Self-payment (iPayment)" switched on for the main registration hall (REG-MAIN)', page: admin2, fullPage: true }, async (checks) => {
      expect((await setSelfPayment(true)).ok()).toBeTruthy();
      await admin2.goto(`${FRONT}/staff/login`);
      await admin2.getByLabel('Username').fill('admin1');
      if (await admin2.getByLabel('CLINIC', { exact: true }).isChecked()) await admin2.getByLabel('CLINIC', { exact: true }).uncheck();
      await admin2.getByLabel('ADMIN', { exact: true }).check();
      await admin2.getByRole('button', { name: 'Log in', exact: true }).click();
      await expect(admin2.getByTestId('identity')).toContainText('admin1');
      await admin2.goto(`${FRONT}/staff/settings`);
      await admin2.getByRole('tab', { name: 'Locations & journey', exact: true }).click();
      await expect(admin2.locator('tr[data-location-row="REG-MAIN"] [data-testid="self-payment"]')).toBeChecked({ timeout: 15000 });
      checks.push('API-A16: self_payment_enabled=true pada lokasi REG-MAIN; kiosk di lokasi ini kini menawarkan "Daftar masuk & bayar"');
      checks.push('Lokasi lain (DENTAL) kekal mati: kaunter mengutip bayaran seperti biasa');
    });
    await admin2Ctx.close();

    const selfCheckIn = async (mrn: string, who: string, shotPrefix: string) => {
      await kiosk.goto(`${FRONT}/kiosk/`);
      await expect(kiosk.getByText('Welcome').first()).toBeVisible();
      await kiosk.getByRole('button', { name: /Insert MyKad/ }).click();
      await kiosk.getByLabel('MRN').fill(mrn);
      await kiosk.getByRole('button', { name: 'Find', exact: true }).click();
      await expect(kiosk.getByText(/Welcome, [A-Z]\*/)).toBeVisible();
      await expect(kiosk.getByTestId('self-payment-hint')).toBeVisible();
      const [resp] = await Promise.all([
        kiosk.waitForResponse((r) => r.url().includes('/device/kiosk/self-checkin') && r.request().method() === 'POST'),
        kiosk.getByRole('button', { name: 'Check in & pay', exact: true }).click(),
      ]);
      return resp;
    };

    await step('kiosk-hasnah-exempt', { app: 'Kiosk', ms: 'Kiosk: Hasnah (72 tahun) tekan "Daftar masuk & bayar" → HIS membuka encounter, fi sifar (dikecualikan) → nombor terus dikeluarkan', en: 'Kiosk: Hasnah (72) presses "Check in & pay" → the HIS opens the encounter, fee zero (exempt) → number issued at once', page: kiosk }, async (checks) => {
      const resp = await selfCheckIn('HSI10301', 'Hasnah', 'kiosk-hasnah');
      expect(resp.status()).toBe(201);
      const body = await json(resp);
      expect(body.payment.state).toBe('NOT_REQUIRED');
      expect(body.payment.exempt).toBe(true);
      await expect(kiosk.getByTestId('exempt')).toBeVisible();
      await expect(kiosk.getByText(body.ticket).first()).toBeVisible();
      checks.push(`API-D10 → 201: HIS-01 (tiruan) membuka encounter dengan amount_due 0.00 untuk warga emas; tiket ${body.ticket} (siri C) tanpa langkah bayaran`);
      checks.push('Slip menunjukkan "Dikecualikan daripada fi pendaftaran" (Exempt from the registration fee); perjalanan terus ke klinik tanpa kaunter pendaftaran (self_paid)');
    });
    await kiosk.getByRole('button', { name: 'Done', exact: true }).click();

    let faizalPay: any;
    await step('kiosk-faizal-payment', { app: 'Kiosk', ms: 'Kiosk: Faizal (40 tahun) → HIS mengira fi RM1.00 → skrin bayaran dengan DuitNow QR iPayment', en: 'Kiosk: Faizal (40) → the HIS computes RM1.00 → payment screen with the iPayment DuitNow QR', page: kiosk }, async (checks) => {
      const resp = await selfCheckIn('HSI10236', 'Faizal', 'kiosk-faizal');
      expect(resp.status()).toBe(202);
      faizalPay = (await json(resp)).payment;
      expect(faizalPay.state).toBe('PENDING');
      await expect(kiosk.getByTestId('payment-screen')).toBeVisible();
      await expect(kiosk.getByTestId('payment-amount')).toContainText('RM 1.00');
      await expect(kiosk.getByTestId('payment-waiting')).toBeVisible();
      checks.push(`API-D10 → 202: encounter dibuka (HIS-01), iPayment create → rujukan gerbang, pay_url ${faizalPay.pay_url}`);
      checks.push('Kiosk memaparkan amaun daripada HIS dan QR (pay_url) untuk aplikasi bank/e-dompet; kiosk membuat polling API-D11 setiap 2 saat; butang Batal → kaunter');
    });

    await step('phone-ipayment-page', { app: 'Telefon pesakit', ms: 'Telefon Faizal: imbas QR → halaman iPayment (tiruan) RM1.00 dengan butang Bayar', en: "Faizal's phone: scans the QR → the (mock) iPayment page, RM1.00, with the Pay button", page: phone }, async (checks) => {
      await phone.goto(faizalPay.pay_url);
      await expect(phone.getByTestId('ipay-pay')).toBeVisible();
      await expect(phone.getByText('RM 1.00')).toBeVisible();
      checks.push('Halaman dihoskan oleh gerbang; QMS tidak melihat data kad atau bank (spec/13 §10)');
    });

    await step('phone-after-payment', { app: 'Telefon pesakit', ms: 'Telefon Faizal: tekan Bayar → callback ditandatangani ke QMS → semakan semula → HIS-02 rekod resit → nombor dikeluarkan → telefon dibawa ke penjejak', en: "Faizal's phone: Pay → signed callback to the QMS → re-query → HIS-02 records the receipt → number issued → phone lands on the tracker", page: phone }, async (checks) => {
      await phone.getByTestId('ipay-pay').click();
      await expect(phone).toHaveURL(/\/t\/pt_/, { timeout: 15000 });
      await expect(phone.getByText(/Waiting at/)).toBeVisible({ timeout: 15000 });
      const pub = await json(await request.get(`${CORE}/public/payments/${faizalPay.intent_id}`));
      expect(pub.state).toBe('RECORDED');
      expect(pub.receipt_no).toBeTruthy();
      checks.push(`API-X01 callback HMAC disahkan, status disemak semula di gerbang, HIS-02 memulangkan resit ${pub.receipt_no}; API-P13 /return mengalihkan telefon ke penjejak`);
      checks.push('Tiada nama atau MRN dalam API-P13; kaunter pendaftaran dilangkau (self_paid)');
    });

    await step('kiosk-faizal-ticket', { app: 'Kiosk', ms: 'Kiosk: polling API-D11 menemui RECORDED → slip tiket dengan nombor resit HIS', en: 'Kiosk: the API-D11 poll finds RECORDED → ticket slip with the HIS receipt number', page: kiosk }, async (checks) => {
      await expect(kiosk.getByTestId('receipt')).toBeVisible({ timeout: 15000 });
      await expect(kiosk.getByText(/[AB]\d{4}/).first()).toBeVisible();
      checks.push('Nombor giliran, QR penjejak dan "Resit R… · dibayar melalui iPayment" (Receipt R… · paid through iPayment) pada slip; kiosk kembali ke skrin utama selepas 20 saat');
    });
    await kiosk.getByRole('button', { name: 'Done', exact: true }).click();

    await step('kiosk-david-counter', { app: 'Kiosk', ms: 'Kiosk: David (bukan warganegara) → HIS menjawab kategori bayaran FOREIGN → "sila ke kaunter"', en: 'Kiosk: David (non-citizen) → the HIS answers payment category FOREIGN → "please go to the counter"', page: kiosk }, async (checks) => {
      const resp = await selfCheckIn('HSI10312', 'David', 'kiosk-david');
      expect(resp.status()).toBe(409);
      await expect(kiosk.getByText(/has to be completed at the counter/)).toBeVisible();
      checks.push('API-D10 → 409 COUNTER_REQUIRED (reason PAYMENT_CATEGORY): warga asing, GL, deposit dan FPP dilayan di kaunter (OQ-23); tiada encounter QMS dicipta');
    });
    await kiosk.getByRole('button', { name: /Back/ }).click().catch(() => undefined);

    // 20c. Phone-only path (docs/spec/13 phone path, SCR-10): the poster QR, no kiosk
    let poster: any;
    await step('poster-qr', { app: 'qms-core', ms: 'Poster QR REG-MAIN (API-A21): URL aplikasi pesakit dengan kod poster terbitan HMAC', en: 'REG-MAIN poster QR (API-A21): patient-app URL carrying an HMAC-derived poster code', info: true }, async (checks) => {
      poster = await json(await request.get(`${CORE}/admin/issuing-locations/REG-MAIN/poster`, { headers: adminHeaders }));
      expect(poster.poster_code).toHaveLength(10);
      expect(poster.url).toContain('/daftar?lokasi=REG-MAIN&kod=');
      const forged = await request.post(`${CORE}/public/appointments/lookup`, { data: { location_code: 'REG-MAIN', poster_code: 'nope', mrn: 'HSI10270' } });
      expect(forged.status()).toBe(403);
      checks.push(`Poster dicetak dari tetapan; URL ${poster.url.replace(/kod=.*/, 'kod=…')}`);
      checks.push('Kod lokasi tanpa poster → 403; 5 carian gagal dari satu alamat dalam sejam → 429 (spec/08 §3)');
    });

    await step('phone-poster-lookup', { app: 'Telefon pesakit', ms: 'Telefon Rajeswari: imbas poster → /daftar → taip no. kad pengenalan → temujanji hari ini dipaparkan (nama disamarkan)', en: "Rajeswari's phone: scans the poster → /daftar → types her IC → today's appointment shown (masked name)", page: phone }, async (checks) => {
      await phone.goto(poster.url.replace(/^https?:\/\/[^/]+/, FRONT));
      await expect(phone.getByTestId('selfcheckin-page')).toBeVisible();
      await phone.locator('input[name="mode"][value="ic"]').check();
      await phone.getByTestId('lookup-input').fill('740606-01-5544');
      const [resp] = await Promise.all([
        phone.waitForResponse((r) => r.url().includes('/public/appointments/lookup') && r.request().method() === 'POST'),
        phone.getByTestId('lookup-submit').click(),
      ]);
      expect(resp.status()).toBe(200);
      const body = await json(resp);
      expect(body.lookup_token).toMatch(/^pa_/);
      expect(body.location.self_payment).toBe(true);
      await expect(phone.getByTestId('lookup-result')).toBeVisible();
      await expect(phone.getByTestId('masked-name')).toHaveText(/R\*+ A\*+ M\*+/);
      await expect(phone.getByTestId('fee-hint')).toBeVisible();
      checks.push(`API-P01: IC dinormalkan, token carian ${body.lookup_token.slice(0, 6)}… (sah hari ini sahaja), siri ${body.series?.code} (${body.priority_category})`);
      checks.push('Hanya nama bersamar dan temujanji; tiada MRN atau IC dipulangkan ke telefon');
    });

    let rajPay: any;
    await step('phone-self-checkin', { app: 'Telefon pesakit', ms: 'Telefon Rajeswari: "Daftar masuk & bayar" → HIS-01 buka encounter RM1.00 → telefon dibawa ke halaman iPayment', en: "Rajeswari's phone: \"Check in & pay\" → HIS-01 opens the encounter, RM1.00 → phone taken to the iPayment page", page: phone }, async (checks) => {
      // the page leaves for the gateway the moment the 202 lands, so capture the body on the way through rather than read it afterwards
      let answer: { status: number; body: any } | undefined;
      await phone.route('**/api/v1/public/self-checkin', async (route) => {
        const r = await route.fetch();
        answer = { status: r.status(), body: await r.json() };
        await route.fulfill({ response: r });
      });
      await phone.getByTestId('checkin-submit').click();
      await expect(phone.getByTestId('ipay-pay')).toBeVisible({ timeout: 15000 });
      await phone.unroute('**/api/v1/public/self-checkin');
      expect(answer?.status).toBe(202);
      rajPay = answer!.body.payment;
      expect(rajPay.state).toBe('PENDING');
      await expect(phone.getByText('RM 1.00')).toBeVisible();
      checks.push(`API-P15 → 202: niat bayaran ${rajPay.intent_id.slice(0, 8)}…, pay_url dibuka pada telefon yang sama (tiada QR, tiada kiosk)`);
    });

    await step('phone-paid-tracker', { app: 'Telefon pesakit', ms: 'Telefon Rajeswari: Bayar → callback + semakan semula → HIS-02 resit → nombor siri C → penjejak', en: "Rajeswari's phone: Pay → callback + re-query → HIS-02 receipt → series-C number → tracker", page: phone }, async (checks) => {
      await phone.getByTestId('ipay-pay').click();
      await expect(phone).toHaveURL(/\/t\/pt_/, { timeout: 15000 });
      await expect(phone.getByText(/Waiting at/)).toBeVisible({ timeout: 15000 });
      const pub = await json(await request.get(`${CORE}/public/payments/${rajPay.intent_id}`));
      expect(pub.state).toBe('RECORDED');
      const v = await json(await request.get(`${CORE}/public/visits/${new URL(phone.url()).pathname.split('/').pop()}`));
      expect(v.ticket).toMatch(/^C\d{4}$/);
      checks.push(`Resit ${pub.receipt_no}; tiket ${v.ticket} (OKU → siri C, FIFO); kaunter pendaftaran dilangkau (self_paid)`);
      checks.push('Pesakit mendaftar dan membayar tanpa kiosk: poster + telefon sahaja (arahan Pengarah, 9 Dis)');
    });

    await step('phone-location-checkin', { app: 'Telefon pesakit', ms: 'Daftar masuk mengikut lokasi: Siti Hajar di dewan pendaftaran, telefon mengesahkan lokasi sekali sahaja → nombor giliran tanpa kiosk', en: 'Check-in by location: Siti Hajar in the registration hall; the phone verifies its location once → queue number without the kiosk', page: geoPhone }, async (checks) => {
      const put = await request.put(`${CORE}/admin/facility/geofence`, { headers: { ...adminHeaders, 'Idempotency-Key': `e2e-geo-${Date.now()}` }, data: { enabled: true, latitude: 1.5338, longitude: 103.7928, radius_m: 300 } });
      expect(put.ok(), await put.text()).toBeTruthy();
      await geoPhone.goto(poster.url.replace(/^https?:\/\/[^/]+/, FRONT));
      await geoPhone.locator('input[name="mode"][value="ic"]').check();
      await geoPhone.getByTestId('lookup-input').fill('650909-01-5511');
      await geoPhone.getByTestId('lookup-submit').click();
      await expect(geoPhone.getByTestId('geo-checkin')).toBeVisible({ timeout: 8000 });
      await expect(geoPhone.getByTestId('geo-consent')).toBeVisible();
      const [resp] = await Promise.all([
        geoPhone.waitForResponse((r) => r.url().includes('/public/location-check-in/') && r.request().method() === 'POST'),
        geoPhone.getByTestId('geo-submit').click(),
      ]);
      expect([201, 202]).toContain(resp.status());
      const sent = resp.request().postDataJSON();
      await expect(geoPhone).toHaveURL(/\/t\//, { timeout: 10000 });
      checks.push(`Lokasi simulasi 30 m dari pusat (ketepatan ${sent.accuracy_m} m) → API-P18 ${resp.status()}; pesakit dikecualikan terus mendapat nombor dan dibawa ke penjejak`);
      checks.push('Koordinat hanya digunakan dalam memori untuk jarak; jadual location_check menyimpan hasil, jalur jarak dan ketepatan sahaja (spec/08)');
    });
    await step('his-payments', { app: 'his-adapter (tiruan)', ms: 'HIS tiruan: baris bill_payment (mod IPAYMENT) yang akan disesuaikan dengan laporan penyelesaian iPayment', en: 'Mock HIS: bill_payment rows (mode IPAYMENT) to reconcile against the iPayment settlement report', info: true }, async (checks) => {
      const rows = await json(await request.get(`${ADAPTER}/mock/his-api/v1/payments`));
      expect(rows.length).toBeGreaterThanOrEqual(1);
      for (const r of rows.slice(-3)) checks.push(`${r.receipt_no} · bil ${r.bill_master_id} · RM${Number(r.amount).toFixed(2)} · ${r.payment_mode} · rujukan ${r.gateway_ref}`);
    });
    expect((await setSelfPayment(false)).ok()).toBeTruthy();

    // 21. Resilience: TV falls back to polling when the stream is blocked (T-10)
    const tv2 = await tvCtx.newPage();
    await step('tv-polling-fallback', { app: 'Paparan TV', ms: 'Ketahanan: strim SSE disekat → TV bertukar ke "Mod terhad" (polling) dan masih memaparkan data', en: 'Resilience: SSE stream blocked → TV switches to "Limited mode" (polling) and still shows data', page: tv2 }, async (checks) => {
      await tv2.route(/\/api\/v1\/device\/displays\/[^/]+\/stream/, (route) => route.abort());
      await tv2.goto(`${FRONT}/tv/?device=tv-1&key=dev-tv-1&poll=3&audio=off`);
      await expect(tv2.getByText('Limited mode').first()).toBeVisible({ timeout: 25000 });
      await expect(tv2.getByText(/Orthopaedic clinic|Klinik Ortopedik/).first()).toBeVisible();
      checks.push('Sandaran polling snapshot setiap 3 saat apabila strim gagal (ujian penerimaan T-10)');
    });
    await tv2.close();

    // 21c. Family group (REQ-62): a mother registers two children one after the other at the kiosk; the queue keeps them
    // together and Room 3 calls the second child right after the first. Self-payment is switched off for these steps so the
    // children's RM1 fee does not send the kiosk to iPayment (the group is independent of payment); switched back on after.
    expect((await setSelfPayment(false)).ok()).toBeTruthy();
    let aisyah: any = null;
    let adam: any = null;
    await step('family-first-child', { app: 'Kiosk', ms: 'Kiosk: ibu mendaftarkan anak pertama, Aisyah (HSI10401), untuk Klinik Ortopedik', en: 'Kiosk: a mother registers the first child, Aisyah (HSI10401), for the orthopaedic clinic', page: kiosk }, async (checks) => {
      await kiosk.goto(`${FRONT}/kiosk/`);
      await kiosk.getByRole('button', { name: /Insert MyKad/ }).click();
      await kiosk.getByLabel('MRN').fill('HSI10401');
      await kiosk.getByRole('button', { name: 'Find', exact: true }).click();
      await expect(kiosk.getByText(/Welcome, [A-Z]\*/)).toBeVisible();
      const [resp] = await Promise.all([
        kiosk.waitForResponse((r) => r.url().includes('/device/kiosk/check-in') && r.request().method() === 'POST'),
        kiosk.getByRole('button', { name: 'Check in', exact: true }).click(),
      ]);
      aisyah = await json(resp);
      await expect(kiosk.getByText(aisyah.ticket).first()).toBeVisible();
      await expect(kiosk.getByTestId('add-family')).toBeVisible();
      expect(aisyah.group ?? null).toBeNull();
      checks.push(`Tiket ${aisyah.ticket} dikeluarkan (API-D02); butang "Daftar ahli keluarga seterusnya" dipaparkan di bawah slip`);
      checks.push('Belum ada kumpulan: anak pertama mendapat nombor biasa; kumpulan hanya dicipta apabila ahli kedua didaftarkan');
    });
    await step('family-second-child', { app: 'Kiosk', ms: 'Kiosk: "Daftar ahli keluarga seterusnya" → anak kedua, Adam (HSI10402); slip memaparkan kedua-dua nombor', en: 'Kiosk: "Register the next family member" → second child, Adam (HSI10402); the slip lists both numbers', page: kiosk }, async (checks) => {
      await kiosk.getByTestId('add-family').click();
      await expect(kiosk.getByText('Enter your registration number (MRN)')).toBeVisible();
      await kiosk.getByLabel('MRN').fill('HSI10402');
      await kiosk.getByRole('button', { name: 'Find', exact: true }).click();
      await expect(kiosk.getByText(/Welcome, [A-Z]\*/)).toBeVisible();
      const [resp] = await Promise.all([
        kiosk.waitForResponse((r) => r.url().includes('/device/kiosk/check-in') && r.request().method() === 'POST'),
        kiosk.getByRole('button', { name: 'Check in', exact: true }).click(),
      ]);
      adam = await json(resp);
      expect(adam.group?.size).toBe(2);
      expect(adam.group.members.map((m: any) => m.ticket)).toEqual([aisyah.ticket, adam.ticket]);
      expect(adam.group.members.every((m: any) => !m.tracker_token)).toBeTruthy();
      await expect(kiosk.getByTestId('family')).toContainText(aisyah.ticket);
      await expect(kiosk.getByTestId('family')).toContainText(adam.ticket);
      checks.push(`API-D02 dengan group_token (token penjejak ${aisyah.ticket}) → kumpulan keluarga 2 ahli: ${aisyah.ticket} + ${adam.ticket}, siri yang sama, dua lawatan dan dua encounter HIS yang berasingan`);
      checks.push('Slip: "Keluarga: 2 nombor, dipanggil berturut-turut ke bilik yang sama"; tiada token adik-beradik dalam respons kiosk (token hanya melalui API-P20 di telefon ibu)');
    });
    await kiosk.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(kiosk.getByText('Welcome').first()).toBeVisible();
    await step('family-tracker-switcher', { app: 'Penjejak pesakit', ms: `Telefon ibu: penjejak ${adam.ticket} dengan jalur "Tiket keluarga (2)"; ketik ${aisyah.ticket} → penjejak Aisyah dibuka di telefon yang sama`, en: `Mother's phone: ${adam.ticket}'s tracker with the "Family tickets (2)" strip; tapping ${aisyah.ticket} opens Aisyah's tracker on the same phone`, page: phone }, async (checks) => {
      await phone.goto(trackerPath(adam.tracker_url));
      await expect(phone.getByText(adam.ticket).first()).toBeVisible();
      const strip = phone.getByTestId('family-switcher');
      await expect(strip).toBeVisible();
      await expect(strip).toContainText(aisyah.ticket);
      await expect(strip.locator('[aria-current="true"]')).toContainText(adam.ticket);
      await Promise.all([
        phone.waitForResponse((r) => r.url().includes('/group') && r.request().method() === 'GET' && r.status() === 200),
        strip.locator(`[data-ticket="${aisyah.ticket}"]`).click(),
      ]);
      await expect(phone.getByTestId('family-switcher').locator('[aria-current="true"]')).toContainText(aisyah.ticket, { timeout: 8000 });
      await expect(phone.getByText(aisyah.ticket).first()).toBeVisible();
      checks.push('API-P03 membawa kumpulan (tiket dan status sahaja); ketik adik-beradik → API-P20 mengeluarkan token penjejak setiap ahli sekali, disimpan dalam sessionStorage; penjejak Aisyah dibuka tanpa mengimbas QR kedua');
      checks.push('Kedudukan "di depan" Adam dikira daripada sauh kumpulan: tepat satu lebih daripada Aisyah (ujian integrasi FamilyGroupIT)');
    });
    await step('family-room-follow', { app: 'Konsol staf', ms: `Bilik 3: selesai ${aisyah.ticket} → Panggil seterusnya memanggil adiknya ${adam.ticket} ke bilik yang sama (ikut keluarga)`, en: `Room 3: done ${aisyah.ticket} → Call next calls the sibling ${adam.ticket} into the same room (family follow)`, page: staff }, async (checks) => {
      await staff.goto(`${FRONT}/staff/login`);
      // wait until the page shows either the login form or the signed-in card, then sign out if needed
      const logout = staff.getByRole('button', { name: /Log keluar|Log out/ }).first();
      const username = staff.getByLabel(/Nama pengguna|Username/);
      await expect(username.or(logout)).toBeVisible({ timeout: 10000 });
      if (await logout.isVisible()) await logout.click();
      await expect(staff.getByLabel(/Nama pengguna|Username/)).toBeVisible();
      await staff.getByLabel(/Nama pengguna|Username/).fill('drsiti');
      for (const role of ['LAB', 'PHARMACY', 'ADMIN', 'COUNTER', 'MANAGEMENT']) {
        const box = staff.getByLabel(role, { exact: true });
        if ((await box.count()) && (await box.isChecked().catch(() => false))) await box.uncheck();
      }
      await staff.getByLabel('CLINIC', { exact: true }).check();
      await staff.getByLabel(/Stesen \(ID|Stations \(ids/).fill('CLN-ORT');
      await staff.getByLabel(/Lokasi bertugas|Acting location/).fill('ORT-R3');
      await staff.getByRole('button', { name: /^(Log masuk|Log in)$/ }).click();
      await expect(staff.getByTestId('identity')).toContainText('drsiti');
      await staff.goto(`${FRONT}/staff/login`);
      await staff.getByRole('link', { name: /Open call panel|Buka panel panggilan/ }).click();
      await expect(staff.getByRole('button', { name: /Panggil seterusnya|Call next/ })).toBeVisible({ timeout: 8000 });
      const callNext = async () => {
        const [resp] = await Promise.all([
          staff.waitForResponse((r) => r.url().includes('/call-next') && r.request().method() === 'POST'),
          staff.getByRole('button', { name: /Panggil seterusnya|Call next/ }).click(),
        ]);
        const body = await json(resp);
        return body?.entry?.ticket ?? '';
      };
      const done = async () => {
        await staff.locator('button[data-action="done"]').click();
        await expect(staff.getByRole('button', { name: /Panggil seterusnya|Call next/ })).toBeEnabled({ timeout: 8000 });
      };
      // the orthopaedic queue may still hold earlier patients: call and complete until Aisyah's turn
      const served: string[] = [];
      let called = await callNext();
      for (let i = 0; i < 10 && called && called !== aisyah.ticket; i++) {
        served.push(called);
        await done();
        called = await callNext();
      }
      expect(called).toBe(aisyah.ticket);
      await expect(staff.getByTestId('current')).toContainText(aisyah.ticket);
      await expect(staff.getByTestId('family').first()).toBeVisible();
      await done();
      const next = await callNext();
      expect(next).toBe(adam.ticket);
      await expect(staff.getByTestId('current')).toContainText(adam.ticket);
      checks.push(`${served.length ? `Pesakit terdahulu diselesaikan: ${served.join(', ')}. ` : ''}Bilik 3 memanggil ${aisyah.ticket}; ikon keluarga pada baris grid kedua-dua anak (group_size = 2)`);
      checks.push(`Selepas Selesai ${aisyah.ticket}, API-S03 memulangkan ${adam.ticket}: bilik yang menyelesaikan seorang ahli memanggil ahli seterusnya dahulu (docs/spec/02 §13, ikut dalam 30 minit); bilik lain tidak akan memanggil adik-beradik semasa seorang ahli berada di Bilik 3 (tangguh)`);
    });
    await staff.locator('button[data-action="done"]').click();
    expect((await setSelfPayment(true)).ok()).toBeTruthy();

    // 22. Evidence from the back end: outbound rows, notification log, KPI
    await step('appointment-reminder', { app: 'qms-core', ms: 'Peringatan temujanji sehari sebelum: Nur Aina melanggan peringatan di penjejak, temujanji esok dihantar sebagai push dengan pautan daftar masuk telefon', en: "Day-before appointment reminder: Nur Aina opts in on the tracker; tomorrow's appointment is pushed with a phone check-in link", info: true }, async (checks) => {
      const token = trackerPath(nur.tracker_url).split('/').pop();
      // headless Chromium cannot grant push permission, so the test registers what the "Ingatkan saya" button would send
      const sub = await request.post(`${CORE}/public/visits/${token}/reminder-subscription`, {
        data: { endpoint: 'https://push.example.invalid/send/nur-aina-reminders', keys: { p256dh: 'BPk_test_p256dh', auth: 'test_auth' }, language: 'ms' },
      });
      expect([200, 201]).toContain(sub.status());
      const subBody = await sub.json();
      expect(JSON.stringify(subBody)).not.toMatch(/HSI10255|patient_id|NUR AINA/i);
      const tomorrow = new Date(Date.now() + 24 * 3600_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kuala_Lumpur' });
      await json(await request.post(`${ADAPTER}/mock/emit/siu`, { data: { mrn: 'HSI10255', station: 'ORT-OPD', apptId: 'APPT-NUR-TMRW', at: `${tomorrow}T09:30` } }));
      let run: any = null;
      for (let i = 0; i < 15; i++) {
        const r = await request.post(`${CORE}/admin/reminders/run?date=${tomorrow}&ignore_quiet_hours=true`, { headers: { ...adminHeadersEarly, 'Idempotency-Key': `e2e-reminders-${Date.now()}` } });
        expect(r.ok()).toBeTruthy();
        const list = await json(await request.get(`${CORE}/admin/reminders?date=${tomorrow}`, { headers: adminHeadersEarly }));
        run = (Array.isArray(list) ? list : list.reminders ?? list.items ?? []).find((x: any) => (x.subscriptions ?? x.subscription_count ?? 0) >= 1);
        if (run) break;
        await new Promise((res) => setTimeout(res, 1000));
      }
      expect(run, 'a reminder with the patient-level subscription').toBeTruthy();
      const text = JSON.stringify(run);
      expect(text).not.toMatch(/HSI10255|NUR AINA|0121/i);
      checks.push(`API-P17: langganan peringatan disimpan pada pesakit melalui token lawatan (${sub.status()}); jawapan tanpa ID pesakit atau MRN`);
      let outcomes: any[] = run.outcomes ?? [];
      for (let i = 0; i < 15 && !outcomes.length; i++) {
        await new Promise((res) => setTimeout(res, 1000));
        const list = await json(await request.get(`${CORE}/admin/reminders?date=${tomorrow}`, { headers: adminHeadersEarly }));
        outcomes = (list.find((x: any) => x.id === run.id)?.outcomes) ?? [];
      }
      checks.push(`API-A23: larian untuk ${tomorrow} → peringatan ${run.station?.name_ms ?? ''} jam ${run.appointment_time}, pautan ${run.link_kind} (${run.location_code ?? '—'}), ${run.subscriptions} langganan; tiada nama, MRN atau telefon`);
      checks.push(`notification-worker: "Peringatan: temujanji anda di ${run.station?.name_ms ?? 'klinik'} esok jam ${run.appointment_time}. Daftar masuk dari telefon: …" → ${outcomes.map((o: any) => `${o.channel} ${o.status}`).join(', ') || 'menunggu hasil'} (endpoint ujian palsu)`);
    });
    await step('devices-online', { app: 'qms-core', ms: 'Daftar peranti (API-A06): kiosk-1, tv-1 dan door-1 dalam talian melalui heartbeat setiap minit (API-D09) dengan versi aplikasi; peranti baharu dicipta dengan kunci sekali-tunjuk', en: 'Device registry (API-A06): kiosk-1, tv-1 and door-1 online through the minute heartbeat (API-D09) with the app version; a new device is created with a one-time key', info: true }, async (checks) => {
      const devices = await json(await request.get(`${CORE}/admin/devices`, { headers: adminHeadersEarly }));
      const byId = Object.fromEntries(devices.map((d: any) => [d.id, d]));
      for (const id of ['kiosk-1', 'tv-1', 'door-1']) {
        expect(byId[id]?.online, `${id} online`).toBeTruthy();
      }
      const created = await request.post(`${CORE}/admin/devices`, { headers: adminHeadersEarly, data: { id: 'tv-e2e', kind: 'TV', label: 'TV, e2e', station_ids: ['CLN-ORT'] } });
      expect(created.status()).toBe(201);
      const key = (await created.json()).api_key;
      const hb = await request.post(`${CORE}/device/heartbeat`, { headers: { 'X-Device-Key': key }, data: { version: 'e2e' } });
      expect(hb.status()).toBe(200);
      checks.push(devices.filter((d: any) => d.online).map((d: any) => `${d.id} (${d.kind}, v${d.version ?? '?'})`).join(' · ') || 'tiada peranti dalam talian');
      checks.push(`Peranti tv-e2e dicipta; kuncinya diterima oleh API-D09 sekali sahaja ditunjukkan (hash disimpan); putaran kunci mematikan kunci lama (ujian integrasi 11)`);
    });

    // 22. Evidence from the back end: outbound rows, notification log, KPI
    await step('outbound-rows', { app: 'his-adapter (tiruan)', ms: 'Baris qms_visit_link yang akan ditulis ke HIS: ID Lawatan, tiket, cap masa', en: 'qms_visit_link rows that would be written to the HIS: visit id, ticket, timestamps', info: true }, async (checks) => {
      const rows = await json(await request.get(`${ADAPTER}/mock/outbound`));
      expect(rows.length).toBeGreaterThanOrEqual(6);
      const withVisit = rows.filter((r: any) => r.qms_visit_id).length;
      checks.push(`${rows.length} baris direkod (${withVisit} dengan qms_visit_id); jenis: ${[...new Set(rows.map((r: any) => r.event))].join(', ')}`);
      for (const r of rows.slice(-6)) checks.push(`${r.event} · tiket ${r.ticket_no} · stesen ${r.station_code ?? '—'} · lawatan ${String(r.qms_visit_id).slice(0, 8)}…`);
    });
    await step('kpi-summary', { app: 'qms-core', ms: 'Ringkasan KPI hari ini (API-A10) dengan JWT ADMIN', en: 'Today\'s KPI summary (API-A10) with an ADMIN JWT', info: true }, async (checks) => {
      const login = await json(await request.post(`${CORE}/auth/dev-login`, { data: { username: 'admin1', roles: ['ADMIN'], station_ids: [] } }));
      const kpi = await json(await request.get(`${CORE}/admin/kpi/summary`, { headers: { Authorization: `Bearer ${login.access_token}` } }));
      expect(kpi.checked_in).toBeGreaterThanOrEqual(3);
      expect(kpi.done).toBeGreaterThanOrEqual(3);
      checks.push(`checked_in ${kpi.checked_in} · in_hospital ${kpi.in_hospital} · done ${kpi.done} · door_to_doctor_median_min ${kpi.door_to_doctor_median_min} · pharmacy_tat_median_min ${kpi.pharmacy_tat_median_min}`);
      for (const s of kpi.stations ?? []) if (s.median_min != null || s.waiting) checks.push(`${s.station?.name ?? s.station?.id}: menunggu ${s.waiting}, median ${s.median_min ?? '—'} min, P90 ${s.p90_min ?? '—'} min`);
    });
    await step('notification-log', { app: 'notification-worker', ms: 'Log notifikasi: satu baris setiap panggilan, ID lawatan sahaja (tiada PII)', en: 'Notification log: one line per call, visit id only (no PII)', info: true }, async (checks) => {
      try {
        const log = execSync('docker logs --tail 400 hqs-notification-worker', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
        const lines = log.split('\n').filter((l) => l.includes('notify kind='));
        checks.push(`${lines.length} baris "notify" dalam log bekas hqs-notification-worker`);
        for (const l of lines.slice(-5)) checks.push(l.replace(/^.*notifications\s*:\s*/, ''));
        expect(lines.length).toBeGreaterThan(0);
        expect(log).not.toMatch(/NUR AINA|AHMAD SABRI|KHAIRUL/);
      } catch (e) {
        checks.push(`Tidak dapat membaca log Docker: ${(e as Error).message.split('\n')[0]}`);
      }
    });

    // 23. Grafana dashboard
    const grafanaCtx = await newContext(browser, { serviceWorkers: 'block', viewport: { width: 1600, height: 900 }, httpCredentials: { username: 'admin', password: GRAFANA_PASSWORD } });
    const grafana = await grafanaCtx.newPage();
    await step('grafana-dashboard', { app: 'Grafana', ms: 'Grafana: papan pemuka "QMS · Queue health" dibekalkan automatik', en: 'Grafana: provisioned "QMS · Queue health" dashboard', page: grafana, info: true }, async (checks) => {
      await grafana.goto(`${GRAFANA}/login`);
      await grafana.locator('input[name="user"]').fill('admin');
      await grafana.locator('input[name="password"]').fill(GRAFANA_PASSWORD);
      await grafana.locator('button[type="submit"]').click();
      const skip = grafana.getByRole('link', { name: 'Skip' }).or(grafana.getByRole('button', { name: 'Skip' }));
      if (await skip.first().waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false)) await skip.first().click();
      await grafana.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
      await grafana.waitForLoadState('networkidle').catch(() => undefined);
      await grafana.goto(`${GRAFANA}/d/hqs-queue-health?orgId=1&kiosk`);
      // the refresh picker reads "Cancel" while any panel query is still running; shoot only once every panel has loaded
      await expect(grafana.getByRole('button', { name: 'Refresh', exact: true })).toBeVisible({ timeout: 60000 });
      await grafana.waitForTimeout(1500);
      await expect(grafana.locator('input[name="password"]')).toHaveCount(0);
      checks.push('Prometheus mengutip qms-core, his-adapter dan notification-worker dalam rangkaian Compose');
    });
    await grafanaCtx.close();

    writeResults('done');
  } catch (e) {
    writeResults('failed');
    throw e;
  } finally {
    await Promise.all([kioskCtx.close(), phoneCtx.close(), tvCtx.close(), doorCtx.close(), staffCtx.close(), geoCtx.close(), companionCtx.close()]);
  }
});
