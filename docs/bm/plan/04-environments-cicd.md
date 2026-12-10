# Pelan 04 · Persekitaran, CI/CD dan penyediaan operasi

> Terjemahan versi Inggeris (master) bertarikh 6 Dis 2026. Jika terdapat perbezaan, versi Inggeris di `docs/spec` atau `docs/plan` diguna pakai.

**Tujuan:** persekitaran daripada komputer riba pembangun hingga ke produksi pilot di MyGovCloud, pipeline yang memindahkan kod antara persekitaran tersebut, dan baseline operasi (rahsia, backup, pemantauan). Keputusan: [ADR-0015](../../adr/0015-compose-first-k3s-later.md) (Compose dahulu), [ADR-0002](../../adr/0002-maven-toolchains-java25-core-java8-client.md) (binaan).

## 1. Persekitaran

> **6 Dis 2026:** pengehosan produksi (MyGovCloud atau pelayan HSI sendiri) diputuskan setelah sistem sedia (OQ-14, sasaran minggu 14). Pembangunan dan UAT berjalan di infrastruktur pasukan projek. Reka bentuk di bawah ditulis supaya stack Compose yang sama boleh berjalan di mana-mana satu daripada kedua-dua tempat tersebut.

| Persekitaran | Lokasi | Tujuan | Data | Akses |
|---|---|---|---|---|
| Lokal | Mesin pembangun, `infra/docker-compose.yml` | Pembangunan dan demo skeleton | Seed set data kanonik; mock HIS | Pembangun |
| Dev | Pelayan pasukan projek, Compose | Integrasi kerja yang telah digabungkan; deploy setiap malam | Sintetik; mock HIS, kemudian instans ujian HIS yang dibina daripada kod sumber HIS dengan modul outbox | Pasukan |
| UAT | Pelayan pasukan projek (aplikasi + data), Compose; instans ujian HIS dengan data tanpa nama, atau instans ujian HIS milik HSI jika ada | Penerimaan pengguna bersama staf klinik dan farmasi; skrin Vaadin dalam instans ujian HIS | Data ujian HIS tanpa nama | Pasukan, penguji HSI |
| Produksi (pilot) | **Akan diputuskan (OQ-14):** sama ada VM MyGovCloud atau dua pelayan HSI: `qms-app-1` (core, adapter, worker, nginx, pemantauan) dan `qms-data-1` (PostgreSQL, Redis, RabbitMQ) | Pilot | Sebenar | Operasi; break-glass sahaja |
| Edge node | Pelayan kecil dalam LAN hospital (blok klinik); tidak diperlukan jika produksi berjalan di pelayan HSI dalam rangkaian yang sama | Menyalurkan paparan dan menyimpan cache audio semasa gangguan (NFR-09) | Tiada yang kekal | IT HSI |

Rangkaian: gateway hanya mendedahkan `/public/**` dan `/device/**` kepada internet dan hospital; `/staff/**` dan `/admin/**` menerima IP pelayan HIS dan julat VPN hospital; `/integration/**` dan RabbitMQ hanya boleh dicapai daripada rangkaian adapter. `his-adapter` mencapai pangkalan data HIS (outbox dan jadual rujukan) melalui rangkaian hospital menggunakan akaun pangkalan data khusus yang dihadkan kepada jadual milik QMS dan view baca sahaja ([ADR-0017](../../adr/0017-in-house-his-integration.md)). Jika produksi berada di MyGovCloud, sambungan tersebut berjalan melalui VPN tapak-ke-tapak; jika di pelayan HSI, ia kekal dalam LAN.

## 2. Pipeline (GitLab CI)

| Stage | Job | Gate |
|---|---|---|
| build | `mvn -q -T1C verify` (toolchain Java 25); `qms-client` pada JDK 8; `nx affected -t lint,test,build` | Semua hijau |
| contract | Lint OpenAPI; klien terjana adalah terkini (`git diff --exit-code`); ujian skema event antara adapter dan core | Hijau |
| test | Unit; integrasi dengan Testcontainers (PostgreSQL, Redis, RabbitMQ); verifikasi Modulith; unit frontend | Liputan ≥ 70 % pada `qms-core` (NFR-19) |
| security | Trivy pada imej dan kebergantungan; imbasan rahsia; SonarQube (dari Fasa B) | Tiada penemuan kritikal |
| package | Bina imej (`qms-core`, `his-adapter`, `notification-worker`, `frontend-nginx`); tag dengan commit dan versi; push ke Harbor | Imej ditandatangani |
| deploy-dev | Compose pull dan up pada VM dev melalui SSH; smoke test (endpoint health, satu check-in pada mock) | Automatik pada `main` |
| deploy-uat | Sama, kelulusan manual; dry-run migrasi pangkalan data dahulu | Pengurus release |
| deploy-prod | Sama, kelulusan manual dalam tetingkap penyelenggaraan (selepas 18:00); migrasi dilaksanakan; smoke test; pelan rollback dilampirkan | Dua pelulus |

Migrasi pangkalan data menggunakan Flyway, ke hadapan sahaja; perubahan destruktif dijarakkan dua release (expand, migrate, contract). Sesuatu release di-rollback dengan men-deploy semula tag imej sebelumnya; pangkalan data tidak sekali-kali di-rollback dalam produksi.

## 3. Konfigurasi dan rahsia

- Konfigurasi aplikasi melalui pembolehubah persekitaran dan satu `application-<env>.yaml` bagi setiap servis, dikomit tanpa rahsia.
- Rahsia (kata laluan pangkalan data, kunci penandatanganan JWT, kunci VAPID, kelayakan gateway SMS, salt kunci peranti, sijil antara muka HIS) dalam stor rahsia MyGovCloud atau instans Vault pada `qms-data-1`; disuntik semasa deploy; diputar mengikut RB-06 sekurang-kurangnya setiap 180 hari.
- Konfigurasi stesen, peraturan, templat dan peranti ialah data, dieksport setiap malam daripada API admin ke `infra/config-export/` untuk pemulihan bencana (bukan untuk disunting).

## 4. Sandaran dan pemulihan

| Komponen | Kaedah | RPO / RTO |
|---|---|---|
| PostgreSQL | Pengarkiban WAL ke storan objek setiap 5 min; backup asas setiap malam; pengekalan 30 hari | 15 min / 4 jam (pilot) |
| Redis | Tiada (projeksi) | dibina semula semasa mula |
| RabbitMQ | Queue durable pada cakera tempatan; outbox ialah sumber kebenaran | t/b |
| Imej dan konfigurasi | Harbor; Git | t/b |
| Latihan restore | Setiap suku tahun ke dalam UAT; didokumenkan dalam RB-03 | — |

## 5. Pemantauan dan amaran

- Prometheus mengutip (scrape) metrik daripada semua servis, nginx, dan exporter PostgreSQL, Redis dan RabbitMQ; dashboard Grafana disenaraikan dalam [spec/09 §4](../spec/09-nfr-operations.md); Alertmanager menghalakan amaran ke telefon on-call dan saluran pasukan.
- Set amaran daripada NFR-13; setiap amaran dipautkan ke runbook masing-masing (RB-01..RB-08).
- Synthetic check setiap minit dari dalam hospital (edge node) dan dari luar: muatan halaman tracker, endpoint snapshot TV, health servis staf.
- Pengekalan log 30 hari panas, 1 tahun diarkibkan; log tidak mengandungi pengecam ([spec/08 §6](../spec/08-security-pdpa.md)).

## 6. Proses keluaran

1. Cabang feature → merge request → pipeline → semakan oleh seorang pembangun lain.
2. `main` di-deploy ke dev secara automatik; release UAT setiap minggu sepanjang Fasa C; release produksi dalam tetingkap penyelenggaraan, paling banyak dua kali seminggu semasa hypercare, kemudian setiap dua minggu.
3. Setiap release produksi mempunyai rekod perubahan (apa, risiko, rollback) yang diluluskan oleh pengurus release dan IT HSI.
4. Skema versi `YYYY.MM.n`; frontend memaparkan versi pada pengaki untuk tujuan sokongan.

## 7. Tinjauan Fasa 2

Pindahkan servis aplikasi ke k3s pada tiga VM dengan GitOps Argo CD, kekalkan PostgreSQL pada pasangan terurus atau direplikasi, tambah ingress HTTP/2 dengan penghalaan SSE sticky, dan perkenalkan deploy blue/green bagi menghapuskan tetingkap penyelenggaraan ([ADR-0015](../../adr/0015-compose-first-k3s-later.md)).
