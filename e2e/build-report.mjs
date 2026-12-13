// Builds the BM test report (report/index.html) and its PDF from report/results.json written by the Playwright run.
// Usage: node build-report.mjs [--no-pdf]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, 'report');
const results = JSON.parse(fs.readFileSync(path.join(OUT, 'results.json'), 'utf8'));

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KL = 'Asia/Kuala_Lumpur';
const fmtDate = (iso) => new Date(iso).toLocaleDateString('ms-MY', { day: 'numeric', month: 'long', year: 'numeric', timeZone: KL });
const fmtTime = (iso) => new Date(iso).toLocaleTimeString('ms-MY', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZone: KL });
const dur = (ms) => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${ms} ms`);

const { steps, totals, env, startedAt, finishedAt, stack, status } = results;
const checked = steps.filter((s) => s.status !== 'info').length;
const verdict = totals.fail === 0 && status === 'done' ? 'LULUS' : 'GAGAL';
const apps = [...new Set(steps.map((s) => s.app))];
const stackLines = (stack || '').split('\n').filter(Boolean);

const statusLabel = { pass: 'Lulus', fail: 'Gagal', info: 'Bukti' };
const statusEn = { pass: 'Pass', fail: 'Fail', info: 'Evidence' };

const stepHtml = steps.map((s) => `
  <article class="step step--${s.status}" id="langkah-${s.n}">
    <header class="step__head">
      <span class="step__n">${String(s.n).padStart(2, '0')}</span>
      <div class="step__titles">
        <h3>${esc(s.ms)}</h3>
        <p class="en">${esc(s.en)}</p>
      </div>
      <span class="chip chip--${s.status}">${statusLabel[s.status]} <small>${statusEn[s.status]}</small></span>
    </header>
    <div class="step__meta">
      <span>${esc(s.app)}</span>${s.viewport ? `<span>${esc(s.viewport)} px</span>` : ''}<span>${fmtTime(s.at)}</span><span>${dur(s.durationMs)}</span>
    </div>
    ${s.shot ? `<figure class="shot ${s.viewport?.startsWith('390') ? 'shot--phone' : ''}"><img src="${esc(s.shot)}" alt="${esc(s.en)}" loading="lazy"></figure>` : ''}
    ${s.checks?.length ? `<ul class="checks">${s.checks.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}
    ${s.error ? `<pre class="error">${esc(s.error)}</pre>` : ''}
  </article>`).join('\n');

const html = `<title>Ujian Skeleton QMS HSI</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Rubik:wght@500;600;700&family=Public+Sans:ital,wght@0,400;0,500;0,600;1,400&display=swap">
<style>
/* Layout: one-column evidence report; header strip, verdict tiles, scope note, then one card per step with its screenshot. Palette follows the HSI proposal deck (teal, navy, amber). */
:root {
  --bg: #f6f8f8; --surface: #ffffff; --ink: #122230; --muted: #58697a; --line: #d9e2e4;
  --teal: #0f766e; --teal-ink: #0b5b55; --navy: #0f2a3d; --amber: #b45309; --amber-bg: #fdf3e3;
  --pass: #0f766e; --pass-bg: #e3f3f0; --fail: #b42318; --fail-bg: #fde8e6; --info: #1d4ed8; --info-bg: #e7eefc;
  --display: 'Rubik', 'Segoe UI', system-ui, sans-serif; --body: 'Public Sans', 'Segoe UI', system-ui, sans-serif;
}
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) {
  --bg: #0e171d; --surface: #152129; --ink: #e6edf1; --muted: #9fb0bd; --line: #26353f;
  --teal: #2dd4bf; --teal-ink: #5eead4; --navy: #0b1b26; --amber: #fbbf24; --amber-bg: #2b2210;
  --pass: #2dd4bf; --pass-bg: #0f2f2c; --fail: #f87171; --fail-bg: #3a1513; --info: #93c5fd; --info-bg: #15233a; color-scheme: dark; } }
:root[data-theme="dark"] {
  --bg: #0e171d; --surface: #152129; --ink: #e6edf1; --muted: #9fb0bd; --line: #26353f;
  --teal: #2dd4bf; --teal-ink: #5eead4; --navy: #0b1b26; --amber: #fbbf24; --amber-bg: #2b2210;
  --pass: #2dd4bf; --pass-bg: #0f2f2c; --fail: #f87171; --fail-bg: #3a1513; --info: #93c5fd; --info-bg: #15233a; color-scheme: dark; }
* { box-sizing: border-box; }
body { background: var(--bg); color: var(--ink); font: 15px/1.55 var(--body); margin: 0; }
.wrap { max-width: 980px; margin: 0 auto; padding-block: 0 48px; padding-inline: 16px; }
h1, h2, h3 { font-family: var(--display); text-wrap: balance; margin: 0; }
.hdr { background: var(--navy); color: #fff; margin: 0 -16px; padding: 28px 16px 24px; }
.hdr .in { max-width: 948px; margin: 0 auto; }
.hdr .eyebrow { text-transform: uppercase; letter-spacing: .08em; font-size: 12px; opacity: .8; }
.hdr h1 { font-size: 30px; margin-top: 6px; }
.hdr p { margin: 10px 0 0; max-width: 70ch; opacity: .92; }
.hdr .meta { display: flex; flex-wrap: wrap; gap: 8px 22px; margin-top: 14px; font-size: 13px; opacity: .85; }
.tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin-top: 20px; }
.tile { background: var(--surface); border: 1px solid var(--line); border-radius: 10px; padding: 14px 16px; }
.tile .k { display: block; font-size: 12px; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); }
.tile .v { display: block; font: 600 28px/1.1 var(--display); margin-top: 4px; font-variant-numeric: tabular-nums; }
.tile .s { display: block; font-size: 12px; color: var(--muted); margin-top: 4px; }
.tile--verdict .v { color: var(--${verdict === 'LULUS' ? 'pass' : 'fail'}); }
section.note { margin-top: 22px; background: var(--amber-bg); border-left: 4px solid var(--amber); padding: 12px 16px; border-radius: 6px; }
section.note h2 { font-size: 16px; }
section.note p { margin: 6px 0 0; }
.scope { margin-top: 26px; }
.scope h2, .steps h2, .env h2 { font-size: 20px; margin-bottom: 10px; }
.scope table { width: 100%; border-collapse: collapse; font-size: 14px; }
.scope th, .scope td { text-align: left; padding: 7px 8px; border-bottom: 1px solid var(--line); vertical-align: top; }
.scope th { color: var(--muted); font-weight: 600; font-size: 12px; text-transform: uppercase; letter-spacing: .05em; }
.tbl { overflow-x: auto; }
.steps { margin-top: 30px; display: grid; gap: 18px; }
.step { background: var(--surface); border: 1px solid var(--line); border-radius: 12px; padding: 16px 18px; break-inside: avoid; }
.step--fail { border-color: var(--fail); }
.step__head { display: grid; grid-template-columns: auto 1fr auto; gap: 12px; align-items: start; }
.step__n { font: 600 14px/1 var(--display); color: var(--teal-ink); background: var(--pass-bg); border-radius: 6px; padding: 7px 8px; font-variant-numeric: tabular-nums; }
.step--fail .step__n { color: var(--fail); background: var(--fail-bg); }
.step--info .step__n { color: var(--info); background: var(--info-bg); }
.step__titles h3 { font-size: 17px; font-weight: 600; }
.step__titles .en { margin: 2px 0 0; color: var(--muted); font-size: 13px; font-style: italic; }
.chip { font: 600 12px/1 var(--display); border-radius: 999px; padding: 6px 10px; white-space: nowrap; }
.chip small { font-weight: 400; opacity: .8; }
.chip--pass { background: var(--pass-bg); color: var(--pass); }
.chip--fail { background: var(--fail-bg); color: var(--fail); }
.chip--info { background: var(--info-bg); color: var(--info); }
.step__meta { display: flex; flex-wrap: wrap; gap: 6px 16px; color: var(--muted); font-size: 12.5px; margin-top: 8px; font-variant-numeric: tabular-nums; }
.shot { margin: 14px 0 0; border: 1px solid var(--line); border-radius: 8px; overflow: hidden; background: #0f2a3d10; }
.shot img { display: block; width: 100%; max-width: 100%; height: auto; }
.shot--phone { max-width: 340px; }
.checks { margin: 12px 0 0; padding-left: 20px; font-size: 14px; }
.checks li { margin: 3px 0; }
.checks li::marker { color: var(--teal); }
.error { background: var(--fail-bg); color: var(--fail); font-size: 12.5px; padding: 10px 12px; border-radius: 6px; overflow-x: auto; margin: 12px 0 0; white-space: pre-wrap; }
.env { margin-top: 32px; }
.env ul { margin: 0; padding-left: 20px; font-size: 14px; }
.env code { font-size: 13px; }
footer { margin-top: 30px; color: var(--muted); font-size: 12.5px; border-top: 1px solid var(--line); padding-top: 12px; }
@media (max-width: 600px) { .step__head { grid-template-columns: auto 1fr; } .chip { grid-column: 2; justify-self: start; } .hdr h1 { font-size: 24px; } }
@media print {
  body { background: #fff; font-size: 11.5px; }
  .hdr { margin: 0; border-radius: 6px; }
  .step { break-inside: avoid; page-break-inside: avoid; box-shadow: none; }
  .steps { gap: 12px; }
  .shot img { max-height: 560px; width: auto; max-width: 100%; margin: 0 auto; }
  a { color: inherit; text-decoration: none; }
}
</style>
<div class="wrap">
  <header class="hdr"><div class="in">
    <div class="eyebrow">Hospital Sultan Ismail · Sistem Pengurusan Giliran · Laporan ujian hujung ke hujung</div>
    <h1>Walking skeleton dan siri tiket boleh dikonfigurasi: ujian di pelayar dengan HIS tiruan</h1>
    <p>Setiap skrin pesakit, paparan dan staf dipandu secara automatik oleh Playwright (Chromium) terhadap timbunan Docker yang lengkap. Tiada sebarang pembangunan di pihak HIS atau HSI diperlukan: semua event HIS datang daripada <em>his-adapter</em> dalam profil tiruan, mengikut kontrak event yang sama yang akan digunakan oleh jadual outbox HIS.</p>
    <div class="meta"><span>Tarikh: <b>${fmtDate(startedAt)}</b></span><span>Mula ${fmtTime(startedAt)} · tamat ${fmtTime(finishedAt)}</span><span>Pelayar: ${esc(env.browser)} · Playwright ${esc(env.playwright)}</span></div>
  </div></header>

  <div class="tiles">
    <div class="tile tile--verdict"><span class="k">Keputusan</span><span class="v">${verdict}</span><span class="s">${verdict === 'LULUS' ? 'Semua langkah yang disemak lulus' : `${totals.fail} langkah gagal`}</span></div>
    <div class="tile"><span class="k">Langkah disemak</span><span class="v">${totals.pass} / ${checked}</span><span class="s">lulus (pass / checked)</span></div>
    <div class="tile"><span class="k">Bukti tambahan</span><span class="v">${totals.info}</span><span class="s">log, baris integrasi, KPI, Grafana</span></div>
    <div class="tile"><span class="k">Aplikasi diuji</span><span class="v">${apps.filter((a) => /Kiosk|Penjejak|TV|pintu|staf|farmasi|Tetapan/i.test(a)).length}</span><span class="s">kiosk, penjejak, TV, pintu, konsol staf, farmasi dan tetapan giliran</span></div>
  </div>

  <section class="note">
    <h2>Skop ujian ini</h2>
    <p>Aliran demo pelan walking skeleton (docs/plan/01 §6): tiga pesakit daripada HIS tiruan mendaftar masuk di kiosk, dipanggil mengikut susunan berwajaran (pesakit keutamaan dahulu), preskripsi daripada HIS mencipta giliran farmasi secara automatik, dan setiap lawatan ditutup dengan rekod pautan ID Lawatan untuk HIS. Kemas kini 9 Dis 2026 menambah siri tiket boleh dikonfigurasi mengikut kad Pangkal HSI (REQ-38): skrin tetapan ADMIN (siri, peraturan, kaunter, kategori, semakan, aliran), peraturan "kaunter pendaftaran dahulu", kaunter yang hanya memanggil sirinya, TV pendaftaran dengan baris siri, dan penukaran kategori di kaunter apabila pesakit tiada kad (EC-23). Kemas kini 11 Dis 2026: skrin pesakit, kiosk, TV/pintu dan tetapan giliran kini menggunakan sistem reka bentuk baharu SQS HSI (Google Stitch): warna teal dan biru tua, fon Plus Jakarta Sans dan nombor giliran Sora, lencana siri A teal, B indigo, C emas. Skrin operasi staf (panel panggilan, ketibaan, farmasi, makmal) pula mengikut rupa HIS@KKM sedia ada kerana skrin ini akan dibina di dalam HIS (Vaadin 7). Bahasa antara muka: Bahasa Melayu dan Inggeris sahaja (Mandarin dan Tamil dikeluarkan daripada skop pada 11 Dis 2026). Enam ciri tambahan daripada reka bentuk Stitch turut diuji: papan kekunci A–Z kiosk, senarai ketibaan hari ini, pratonton pesakit seterusnya, penapis "Tiba sahaja", bilik berehat ("Rehat") di panel panggilan dan paparan pintu, serta TV pendaftaran mengikut siri. Ciri baharu kumpulan B: tab tetapan "Peraturan giliran" (tidak hadir automatik, lewat tiba) dan "Amaran kapasiti", laporan kepuasan daripada penilaian wajah, peringatan temujanji sehari sebelum, penjejakan peneman, daftar masuk telefon mengikut lokasi (lokasi simulasi 30 m dari pusat HSI), profil masa menunggu daripada sejarah, dan giliran makmal darah (pesanan makmal HIS → langkah makmal sebelum klinik → sampel diambil → keputusan sedia membuka langkah klinik). Pengumuman audio BM/EN di TV diuji melalui ujian unit (TV dalam ujian ini dibisukan dengan audio=off). Langkah notifikasi tolak (Web Push) dan daftar peranti juga ditambah. Kemas kini 12 Dis 2026: kumpulan keluarga (REQ-62) — seorang ibu mendaftarkan dua anak berturut-turut di kiosk ("Daftar ahli keluarga seterusnya"), slip memaparkan kedua-dua nombor, penjejak di telefon ibu bertukar antara tiket anak-anak tanpa imbasan kedua, dan bilik yang selesai anak pertama memanggil adiknya seterusnya ke bilik yang sama. Kemas kini 13 Dis 2026: ujian ini dijalankan pada susunan yang diperkukuh selepas semakan keselamatan: tiada profil lalai, rahsia daripada infra/.env, port hanya pada 127.0.0.1, Content-Security-Policy dan pengepala keselamatan nginx aktif, kunci peranti kiosk diberikan sekali melalui ?key= (tiada kunci dalam aplikasi), dan staf tanpa stesen tidak boleh mengendalikan sebarang giliran. Pembaca MyKad dan SMS berada di luar skop skeleton dan akan diuji dalam fasa pilot.</p>
  </section>

  <section class="scope">
    <h2>Rumusan mengikut aplikasi</h2>
    <div class="tbl"><table>
      <thead><tr><th>Aplikasi</th><th>Langkah</th><th>Lulus</th><th>Gagal</th><th>Bukti</th></tr></thead>
      <tbody>${apps.map((a) => { const g = steps.filter((s) => s.app === a); return `<tr><td>${esc(a)}</td><td>${g.map((s) => `<a href="#langkah-${s.n}">${String(s.n).padStart(2, '0')}</a>`).join(' ')}</td><td>${g.filter((s) => s.status === 'pass').length}</td><td>${g.filter((s) => s.status === 'fail').length}</td><td>${g.filter((s) => s.status === 'info').length}</td></tr>`; }).join('')}</tbody>
    </table></div>
  </section>

  <section class="steps">
    <h2>Langkah dan tangkapan skrin</h2>
    ${stepHtml}
  </section>

  <section class="env">
    <h2>Persekitaran</h2>
    <ul>
      <li>Frontend (imej nginx): <code>${esc(env.frontend)}</code> · qms-core: <code>${esc(env.core)}</code> · his-adapter (tiruan): <code>${esc(env.adapter)}</code></li>
      <li>Timbunan Docker Compose dengan profil <code>apps</code>: ${stackLines.length ? stackLines.map((l) => esc(l.replace(/ Up .*/, ''))).join(', ') : 'tidak direkod'}</li>
      <li>Kunci peranti dev: dev-kiosk-1, dev-tv-1, dev-door-1; log masuk dev: drsiti (CLINIC), ph1 (PHARMACY), admin1 (ADMIN)</li>
      <li>Skrip: <code>e2e/tests/walking-skeleton.spec.ts</code>; laporan dijana oleh <code>e2e/build-report.mjs</code></li>
    </ul>
  </section>

  <footer>Dijana secara automatik daripada hasil Playwright pada ${fmtDate(finishedAt)}, ${fmtTime(finishedAt)} (Asia/Kuala_Lumpur). Nama pesakit dalam tangkapan skrin ialah data ujian daripada HIS tiruan dan sentiasa disamarkan pada skrin pesakit dan awam.</footer>
</div>
`;

fs.writeFileSync(path.join(OUT, 'index.html'), html, 'utf8');
console.log(`report/index.html written (${steps.length} steps, verdict ${verdict})`);

if (!process.argv.includes('--no-pdf')) {
  // The PDF needs a full document; wrap the fragment the artifact publisher would wrap itself.
  const doc = `<!doctype html><html lang="ms"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>${html}</body></html>`;
  const pdfSrc = path.join(OUT, 'index.print.html');
  fs.writeFileSync(pdfSrc, doc, 'utf8');
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1000, height: 1400 } });
  await page.goto(pathToFileURL(pdfSrc).href, { waitUntil: 'networkidle' });
  await page.emulateMedia({ media: 'print', colorScheme: 'light' });
  await page.pdf({ path: path.join(OUT, 'laporan-ujian-walking-skeleton.pdf'), format: 'A4', printBackground: true, margin: { top: '12mm', bottom: '14mm', left: '12mm', right: '12mm' }, displayHeaderFooter: true, headerTemplate: '<div></div>', footerTemplate: '<div style="font-size:8px;color:#58697a;width:100%;text-align:center;font-family:sans-serif">Laporan ujian walking skeleton QMS HSI · muka <span class="pageNumber"></span> / <span class="totalPages"></span></div>' });
  await browser.close();
  fs.rmSync(pdfSrc);
  console.log('report/laporan-ujian-walking-skeleton.pdf written');
}
