# Pelan 01 · Walking skeleton

> Terjemahan versi Inggeris (master) bertarikh 6 Dis 2026. Jika terdapat perbezaan, versi Inggeris di `docs/spec` atau `docs/plan` diguna pakai.

**Tujuan:** inkremen binaan yang pertama. Satu hirisan nipis, hujung ke hujung dan boleh di-deploy daripada pilot yang membuktikan seni bina (modulith, outbox, SSE, event HIS kanonik, susunan berwajaran) terhadap HIS yang di-mock sebelum sebarang kebergantungan vendor dimuktamadkan. Semua yang ada di sini ditanda *Skeleton* dalam daftar keperluan ([spec/00 §5](../spec/00-overview.md)).

## 1. Hirisan

```
his-mock emits SIU + ADT ──► Appointment, Patient stored
        │
kiosk check-in by MRN ──► Visit CHECKED_IN, CLINIC step ACTIVE, ticket A0001, tracker token
        │
patient tracker (SSE) ──► position, estimate, journey
        │
staff-web call-next ──► entry CALLED ──► TV + door show A0001 ──► tracker "your turn"
        │
staff-web serve-complete ──► step DONE ──► his-mock logs SIU^S14 payload
        │
his-mock emits RDE ──► PHARMACY entry (SCREENING) auto-created
        │
pharmacy console mark-ready ──► eligible ──► call to counter 2 ──► done ──► Visit COMPLETED
        │
GET /admin/kpi/summary ──► check-ins 1, door-to-doctor, pharmacy TAT
```

Dua pesakit (satu A, satu P) membuktikan susunan berwajaran dalam demo.

## 2. Dalam dan luar skop

| Dalam skeleton | Di-stub atau di luar skop |
|---|---|
| `qms-core` dengan modul visit, journey (DEPENDENCY, LAST), queue (susunan, call/recall/skip/no-show/serve), display (SSE), analytics (ringkasan), admin (seed sahaja) | UI admin, laporan, heatmap, amaran |
| `his-adapter` dalam profile `mock`: fixture → event kanonik; aliran keluar dilog sebagai teks SIU^S14 | HL7 sebenar (Camel), CDC, fasad FHIR |
| `notification-worker` menggunakan event dan melognya; Web Push jika masa mengizinkan (T-13) | Gateway SMS, peringatan, UI templat |
| Kiosk (kemasukan MRN atau QR, skrin tiket), tracker pesakit, paparan TV, paparan pintu | Pembaca MyKad, klip audio, edge node (bahasa: BM dan EN sahaja; Mandarin dan Tamil dikeluarkan daripada skop pada 11 Dis 2026) |
| `staff-web` sementara: panel klinik dan konsol farmasi | Skrin Vaadin 7, konsol kaunter, find-my-ticket, temujanji saya, check-in kendiri |
| JWT dev login, kunci peranti, token pesakit dengan tempoh luput | CAS 3.6, senarai IP dibenarkan, geofence |
| PostgreSQL, Redis, RabbitMQ, Prometheus, Grafana dalam Compose | Deployment MyGovCloud, sandaran, k3s |
| GitLab CI: binaan, ujian unit dan integrasi, Trivy | Argo CD, gate SonarQube |

## 3. Susun atur repositori

```
hqs/
  backend/
    pom.xml                      parent: Spring Boot 4.1.x BOM, toolchains (25 / 8)
    qms-api/                     openapi.yaml, event schemas (JSON Schema), codegen for server stubs and qms-client
    qms-core/                    Spring Modulith app; Flyway; modules visit, journey, queue, display, analytics, admin
    his-adapter/                 Spring Boot app; profiles: mock (skeleton), hl7, cdc
    notification-worker/         Spring Boot app; consumers; providers: log, webpush, sms
    qms-client/                  Java 8 library generated from qms-api; no Spring, no jakarta
  frontend/
    nx.json, package.json
    apps/kiosk, apps/patient, apps/tv-display, apps/door-display, apps/staff-web
    libs/api (generated), libs/sse, libs/ui, libs/i18n
  his-vaadin/
    README.md                    how a Vaadin 7 view uses qms-client; one sample view
  infra/
    docker-compose.yml           postgres, redis, rabbitmq, prometheus, grafana, qms-core, his-adapter, notification-worker, frontends via nginx
    .env.example, grafana/dashboards/
  docs/
  .gitlab-ci.yml
```

## 4. Versi tetap

| Lapisan | Versi tetap | Nota |
|---|---|---|
| Java | 25 LTS (fallback 21) | [ADR-0002](../../adr/0002-maven-toolchains-java25-core-java8-client.md) |
| Spring Boot | 4.1.x (4.2 jika GA ketika scaffold) | Spring Modulith 2.1.x sepadan dengan 4.1 |
| Binaan | Maven 3.9, plugin toolchains, Flyway, Testcontainers | |
| Pangkalan data | PostgreSQL 16 | |
| Cache dan Pub/Sub | Redis 7 | projeksi sahaja |
| Pemesejan | RabbitMQ 4 | topic exchange `his.events`, `qms.events`, `qms.outbox` |
| Frontend | Angular 22, Nx terkini, Node 22 LTS, `@angular/pwa` | [ADR-0013](../../adr/0013-nx-monorepo-angular-apps.md) |
| Kebolehcerapan | Agen Java OpenTelemetry, Prometheus, Grafana | |
| Kontrak | OpenAPI 3.1 dalam `qms-api`; openapi-generator untuk klien Angular dan klien Java 8 | |

## 5. Langkah binaan dan ujian penerimaan

Setiap langkah berakhir dengan ujian penerimaannya hijau (lulus) dalam CI. Id `T-nn` dirujuk daripada [spec/11](../spec/11-traceability.md).

| Ujian | Langkah | Skop | Penerimaan |
|---|---|---|---|
| T-01 | 1 | Scaffold repo: Maven parent dan modul, ruang kerja Nx, Compose dengan PostgreSQL, Redis, RabbitMQ; rangka pipeline CI | `mvn -q verify` dan `nx run-many -t build` lulus; `docker compose up` sihat; `qms-client` dibina pada JDK 8 |
| T-02 | 2 | Rangka Modulith `qms-core`; Flyway V1 (facility, station, service_point, patient, appointment, his_order, visit, journey_step, queue_entry, ticket_sequence, call_event, patient_token, outbox_event, audit_log); seed HSI dengan LAB-01, CLN-ORT, PHM-OP dan dua peraturan | Ujian pengesahan Modulith lulus; seed wujud selepas mula |
| T-03 | 3 | Kontrak event kanonik dalam `qms-api`; profile mock `his-adapter` menerbitkan MSG-01, MSG-02, MSG-06 daripada fixture; consumer core idempoten | `POST /mock/emit/siu` mewujudkan Appointment dan Lawatan PLANNED; mengulang control id yang sama tidak mengubah apa-apa |
| T-04 | 4 | Kes guna check-in: API-D02 dan API-P02; pembinaan perjalanan bagi lawatan temujanji sahaja; pengagihan nombor giliran; token pesakit | Check-in memulangkan nombor giliran A0001 dan token; check-in kedua pada hari yang sama memulangkan 409 dengan token yang sama; dua check-in selari tidak sekali-kali berkongsi nombor |
| T-05 | 5 | Journey engine v0: DEPENDENCY dan LAST daripada peraturan dalam pangkalan data; kemajuan langkah apabila DONE | Temujanji CLINIC + ORM → langkah [LAB, CLINIC]; RDE → PHARMACY ditambah dengan kebergantungan pada CLINIC |
| T-06 | 6 | Jadual outbox, relay ke RabbitMQ dan Redis Pub/Sub; endpoint SSE API-P04, API-D04, API-D06, API-S02 dengan main semula `Last-Event-ID` dan heartbeat | Klien yang terputus semasa lima event menerima tepat lima event tersebut semasa sambung semula |
| T-07 | 7 | Arahan staf API-S03 hingga API-S08 dengan susunan berwajaran, `MAX_CALLS`, baris audit | Diberi A menyertai 09:20 dan P menyertai 09:29, call next pada 09:41 memulangkan P; recall ketiga menghasilkan NO_SHOW; satu baris audit bagi setiap arahan; p95 call next < 200 ms secara setempat |
| T-08 | 8 | JWT dev (API-S20), pengawal peranan dan stesen, penapis kunci peranti, tempoh luput token pesakit | Kelayakan tiada → 401; stesen salah → 403; token selepas `TOKEN_EXPIRY` → 410 |
| T-09 | 9 | Frontend: kiosk (MRN atau QR → skrin tiket) dan tracker pesakit melalui SSE, BM dan EN | Kedudukan tracker dikemas kini dalam 2 s selepas call next; berfungsi pada lebar 390 px |
| T-10 | 10 | Frontend: paparan TV dan paparan pintu dengan fallback polling | TV memaparkan "Now calling" dan tiga terkini dalam 2 s; memaparkan nombor sahaja; bertukar ke polling apabila strim ditutup |
| T-11 | 11 | `staff-web`: panel panggilan klinik (aliran SCR-11) dan konsol farmasi (peringkat SCR-13) | Keseluruhan hirisan boleh dipandu daripada pelayar tanpa curl |
| T-12 | 12 | RDE → giliran automatik farmasi (peringkat API-S17, kelayakan); serve-complete menerbitkan MSG-11; mock melog SIU^S14 | Selepas RDE, lajur farmasi menunjukkan nombor giliran dalam SCREENING; selepas READY ia boleh dipanggil; log mock mengandungi payload SIU^S14 dengan ID Lawatan dan cap masa |
| T-13 | 13 | `notification-worker` menggunakan `entry.called` dan `five_left`, melog tanpa PII; Web Push pilihan dengan VAPID | Satu baris log bagi setiap event dengan visit id sahaja; jika push diaktifkan, tracker menerima notifikasi semasa panggilan |
| T-14 | 14 | Ringkasan KPI API-A10 daripada CallEvent; OpenTelemetry → Prometheus → dashboard Grafana; CI dengan ujian dan Trivy | Ringkasan menunjukkan check-in dan median door-to-doctor bagi data demo; dashboard dipaparkan; pipeline hijau |

Susunan adalah ketat bagi langkah 1–8; langkah 9–11 boleh dijalankan selari dengan 6–8 setelah kontrak API (langkah 3) diterbitkan.

## 6. Skrip demo

1. `POST /mock/emit/adt` untuk HSI10255 (Nur Aina) dan HSI10241 (Ahmad Sabri, 68); `POST /mock/emit/siu` CLN-ORT 10:00 untuk kedua-duanya.
2. Kiosk: check-in Nur Aina → A0001; buka tracker beliau: kedudukan 1 di CLN-ORT.
3. Kiosk: check-in Ahmad Sabri → P0001; tracker beliau menunjukkan 1 di hadapan.
4. Tunggu atau laraskan jam supaya P telah menunggu ≥ separuh daripada masa menunggu A; staff-web Room 3 *Call next* → **P0001** (susunan berwajaran). TV dan pintu dikemas kini; tracker Ahmad menunjukkan "Your turn, Room 3".
5. *Call next* sekali lagi → A0001. *Done* pada P0001 dan A0001.
6. `POST /mock/emit/rde` untuk Nur Aina → konsol farmasi menunjukkan A0001 dalam Screening. *Start preparing*, *Mark ready*, *Call next to counter 2*, *Done*.
7. Tracker Nur Aina menunjukkan "Visit complete" berserta waktu. `GET /mock/outbound` menyenaraikan dua payload SIU^S14.
8. `GET /admin/kpi/summary` → check-in 2, selesai 1, median door-to-doctor, TAT farmasi.

## 7. Definition of done

- Semua T-01 hingga T-14 hijau dalam CI; stack Compose bermula daripada klon bersih dengan satu arahan.
- Skrip demo berjalan hujung ke hujung dalam masa kurang 10 minit oleh seseorang yang tidak membinanya.
- Tiada kebergantungan `jakarta.*`, Spring atau Vaadin dalam `qms-client`.
- Id spek dirujuk dalam komen kod di tempat tingkah laku dilaksanakan (`REQ-`, `EC-`), supaya jadual kebolehjejakan boleh ditambah lajur *Kod* kemudian.

## 8. Pasukan dan tempoh

Sasaran: minggu 7–10 pelan hala tuju dengan dua pembangun backend dan seorang pembangun frontend, bertindih dengan kerja skrin Vaadin setelah OQ-01 dimuktamadkan. Usaha diambil daripada peruntukan fasa binaan dalam [02-roadmap-24w.md](02-roadmap-24w.md).

## 9. Risiko khusus skeleton

| Risiko | Mitigasi |
|---|---|
| Ketidakserasian Spring Boot 4.x atau Modulith 2.x dengan pustaka yang dipilih | Tetapkan versi semasa scaffold; kekalkan set kebergantungan yang kecil |
| Susunan berwajaran sukar diuji dengan masa sebenar | Suntik `Clock`; ujian menggunakan cap masa tetap (T-07) |
| SSE melalui proksi nginx setempat menimbal event | Matikan penimbalan proksi bagi laluan strim; uji dalam T-06 |
| Perubahan versi Angular 22 dan Nx yang kerap | Kunci versi dalam `package.json`; renovate setiap bulan |

## 10. Status binaan (6 Disember 2026)

Skeleton dibina pada 6 Disember 2026, lebih awal daripada slot roadmap (minggu 7–10), dengan HIS tiruan menggantikan HIS. Sel pertama memaut kepada takrifan langkah dalam §5.

| Langkah | Status | Bukti dan jurang yang tinggal |
|---|---|---|
| [T-01](#5-langkah-binaan-dan-ujian-penerimaan) | Selesai | `mvn verify` lulus bagi lima modul Maven; `qms-client` dikompil dengan `--release 8` dan peraturan enforcer melarang Spring dan jakarta; `docker compose up --wait` melaporkan kelima-lima bekas infrastruktur sihat; `nx run-many -t lint,test,build` lulus 19 tugasan; `.gitlab-ci.yml` sudah ditulis tetapi belum dijalankan pada runner GitLab |
| [T-02](#5-langkah-binaan-dan-ujian-penerimaan) | Selesai | Ujian struktur Modulith lulus (sembilan modul, `shared` dan `security` terbuka); skema Flyway V1 dan seed V2 dengan lapan stesen HSI serta peranti dev |
| [T-03](#5-langkah-binaan-dan-ujian-penerimaan) | Selesai | Titik akhir tiruan `/mock/emit/{adt,siu,orm,rde,charge}` dan `/mock/scenario/demo`; control id yang berulang tidak mengubah apa-apa (`WalkingSkeletonIT`, langkah 1) |
| [T-04](#5-langkah-binaan-dan-ujian-penerimaan) | Selesai | Daftar masuk memulangkan A0001 dan token tracker; daftar masuk kedua dijawab 409 `ALREADY_CHECKED_IN` dengan tiket; keserentakan bergantung pada upsert `ticket_sequence` dan belum diuji beban |
| [T-05](#5-langkah-binaan-dan-ujian-penerimaan) | Selesai | Peraturan DEPENDENCY, LAST dan CONDITIONAL daripada pangkalan data; RDE menambah PHARMACY selepas CLINIC (langkah 4); LOAD_BALANCE dan VIRTUAL_QUEUE ialah skop pilot |
| [T-06](#5-langkah-binaan-dan-ujian-penerimaan) | Selesai | Relay outbox ke RabbitMQ dengan fan-out SSE dalam proses; main semula `Last-Event-ID` disemak secara manual terhadap core yang berjalan; heartbeat 15 s; ujian automatik "tepat lima event semasa sambung semula" masih perlu ditulis |
| [T-07](#5-langkah-binaan-dan-ujian-penerimaan) | Selesai | Susunan berwajaran (A menunggu 21 min, P 12 min, P dipanggil) dan tidak hadir `MAX_CALLS` pada panggilan semula ketiga (langkah 3); baris audit bagi setiap arahan; angka latensi p95 belum diukur |
| [T-08](#5-langkah-binaan-dan-ujian-penerimaan) | Selesai | 401 tanpa kelayakan, semakan kunci peranti, peranan JWT dev (langkah 5); kes tamat tempoh token 410 belum diliputi ujian |
| [T-09](#5-langkah-binaan-dan-ujian-penerimaan) | Selesai | Kiosk (8 spec) dan PWA tracker pesakit (12 spec); larian Playwright memandu kedua-duanya pada 768 px dan 390 px dan melihat tracker bertukar kepada "giliran anda" dalam 2 s selepas panggil seterusnya |
| [T-10](#5-langkah-binaan-dan-ujian-penerimaan) | Selesai | Aplikasi TV dan pintu (9 + 9 spec); larian Playwright melihat "sedang dipanggil" dalam 2 s, menyemak tiada nama atau MRN dipaparkan, dan memaksa sandaran polling dengan menyekat strim |
| [T-11](#5-langkah-binaan-dan-ujian-penerimaan) | Selesai | `staff-web`: log masuk dev, panel panggilan (SCR-11) dan konsol farmasi (SCR-13), 16 spec; keseluruhan slice dipandu dari pelayar oleh larian Playwright; Call pada baris dan Transfer ditangguh ke pilot |
| [T-12](#5-langkah-binaan-dan-ujian-penerimaan) | Selesai | Peringkat farmasi dan kelayakan (langkah 4); tiruan merekod baris `qms.visit.*` dengan id lawatan QMS, tiket dan cap masa (langkah demo 7) |
| [T-13](#5-langkah-binaan-dan-ujian-penerimaan) | Selesai | Worker mencatat satu baris bagi setiap `entry.called` dan `five_left` dengan id lawatan sahaja; Web Push kekal dimatikan |
| [T-14](#5-langkah-binaan-dan-ujian-penerimaan) | Sebahagian | Ringkasan KPI berfungsi pada data demo; `/actuator/prometheus` mendedahkan metrik dan Prometheus mengutip `host.docker.internal`; papan pemuka Grafana diperuntukkan tetapi belum disemak secara visual; tracing dan larian CI masih tertunggak |

Larian pelayar: `e2e/` mengandungi ujian Playwright yang memandu keseluruhan slice melalui lima aplikasi terhadap timbunan Compose dan menulis laporan BM dengan tangkapan skrin serta PDF; larian 6 Disember 2026 (41 langkah, 37 disemak, semuanya lulus) disimpan di bawah `docs/test-reports/2026-12-06-walking-skeleton/`. Ia menemui dan membawa kepada pembaikan: imej nginx menghidangkan setiap fail sebagai `application/octet-stream`, kiosk tidak memaparkan kategori "Warga emas" terbitan umur sebelum daftar masuk, dan tiket TV melimpah keluar kadnya dengan empat lajur.

Kecacatan yang ditemui dan dibaiki semasa menjalankan slice terhadap infrastruktur sebenar: relay outbox menghantar semula setiap event setiap saat kerana transaksinya tidak pernah commit (`@Transactional` yang dipanggil sendiri), panggilan semula ketiga membatalkan tidak hadirnya sendiri, respons SSE tidak mengalirkan header sehingga heartbeat pertama, dan `qms.visit.step_completed` tidak membawa id lawatan. Jurang yang diketahui: `station.status` (EV-12) tidak pernah diterbitkan kerana skeleton tiada arahan jeda atau tutup; fork surefire kekal 30 s selepas ujian.
