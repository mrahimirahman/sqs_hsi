# Hardware notes for the proposal: door displays and clinic QR scanners

Prepared 10 Dec 2026 for the Head of IT's decision on the optional extras in the SQS proposal deck ("Pilihan tambahan" slide). Prices are December 2026 Malaysian market estimates including installation and warranty; quantities are confirmed by the site survey in weeks 1–3 ([02-roadmap-24w](02-roadmap-24w.md)). Nothing here changes the base scope of RM748,500. **Decided 11 Dec 2026:** HOD IT approved the scope and budget and Option A (door displays at the 10 busiest rooms), total RM768,450; the room list and PoE are settled at the survey ([source/hod-it-approval-2026-12-11](../source/hod-it-approval-2026-12-11.md)).

## 1. Clinic QR scanner (in the base scope, 6 × RM800 = RM4,800)

**Why.** HOD IT point 6: a patient who reaches the clinic checks in at the clinic counter by scanning the QR on the ticket slip or on the phone tracker, so the clinic sees who has actually arrived (REQ-43, built: API-S22, screen SCR-21, e2e steps `clinic-arrival`).

**What it is.** A 2D barcode scanner on a hands-free stand, in USB keyboard-wedge mode: it types the scanned text into the focused field and presses Enter. No driver and no software on the counter PC; the staff console page *Ketibaan* (`/staff/arrive/{station}`) is open in the browser with the field focused. The same scanner can be picked up and used handheld.

| Requirement | Value |
|---|---|
| Symbologies | 2D imager (QR, Data Matrix) and 1D; reads from phone screens (LCD/OLED, low brightness, screen protectors) and from thermal paper |
| Interface | USB-HID keyboard; suffix Enter (CR); US keyboard layout |
| Stand | Presentation stand with auto-sense (hands-free), handheld possible |
| Cable | ≥ 1.5 m, USB-A |
| Environment | Indoor, fluorescent and LED lighting; 8 h/day |
| Reference class | Zebra DS2278/DS2208, Honeywell Voyager 1470g/1472g, Newland FR20/FR27, Datalogic QuickScan QD2500 (RM600–RM1,000 with stand) |
| Quantity | 6 clinic counters + 1 spare (in the spares set) |

**Fallback.** The counter can type the ticket number instead of scanning (the e2e run does exactly this on the second scan), so a broken scanner never blocks arrival. The arrival gate per station (`arrival_required`, API-A20) is switched on only after the scanner is in place.

**Decision needed.** None; included. Confirm the six clinic counters at the survey and whether any clinic needs a second counter.

## 2. Door displays (Option A or B)

**Why.** TV displays were removed on the Director's instruction. A door display is then the only visual sign of a call for patients without a smartphone, especially the elderly: it shows the number called to this room, "Sila masuk", and the next numbers. The door display app is already built in the walking skeleton (e2e steps `door-free`, `door-enter`).

**What it is.** A 10.1" commercial signage panel beside the room door, powered over Ethernet (one cable, no power point), running a kiosk-mode browser that opens the room's door URL. The device is registered with a device key in Settings; it streams from `qms-core` and falls back to polling if the stream is blocked (the same mechanism tested for the TV in step `tv-polling-fallback`).

| Requirement | Value |
|---|---|
| Panel | 10.1" IPS 1280×800, 350–400 nits, 24/7 commercial rating, landscape |
| Power and network | PoE (802.3af); VESA 75 or wall bracket beside the door at 1.5 m |
| Software | Android or Linux kiosk browser, auto-start to the door URL, remote reboot |
| Reference class | Qbic TD-1050, ProDVX APPC-10 series, Philips 10BDL series (RM1,100–RM1,600 with mount) |
| Per room | RM1,500 display, mount and installation + RM400 network point with PoE = RM1,900; options below include 5 % contingency |

**PoE.** If the clinic switches already supply PoE, nothing more is needed. Otherwise either a PoE injector per room (about RM120) or one 8-port PoE switch per clinic (about RM900). The survey confirms this; the RM400 network point allows for the injector.

**Content shown.** Number now called, room and doctor, next two numbers, status (Open, Break, Closed), bilingual BM/EN; never a patient name (PDPA, [08-security-pdpa](../spec/08-security-pdpa.md) §5).

### Options as in the deck

| Option | Rooms | Cost (RM, incl. 5 % contingency) | New total (RM) | Within RM770,000? |
|---|---|---|---|---|
| None | 0 | 0 | 748,500 | Yes, RM21,500 left |
| A · 10 busiest clinic rooms | 10 | 19,950 | 768,450 | Yes, RM1,550 left |
| B · all specialist clinic rooms | 21 | 41,900 | 790,400 | No, RM20,400 over |
| A now, the other 11 rooms in Phase 2 (laboratory / whole hospital) | 10 + 11 | 19,950 now, ≈ 21,950 later | 768,450 now | Yes |

Recommendation: **A now**; the remaining rooms join Phase 2, when the laboratory and the rest of the hospital are added.

### Choosing the 10 rooms for Option A

Rank the 21 specialist clinic rooms by these criteria, from HIS appointment counts for the last three months and the survey walk-through:

1. Patients per day (highest first).
2. No line of sight from the waiting chairs to the room door or to the clinic counter.
3. Share of patients aged 60 and above (Medical, Eye and Orthopaedic clinics usually rank highest).
4. At least two rooms in every pilot clinic, so each clinic has a visible pattern.

The clinic heads confirm the list before ordering. A room without a display still works: the patient's phone, the audio call and the counter call remain.

## 3. Lead times

| Item | Order by | Lead time | Installed by |
|---|---|---|---|
| QR scanners | Week 4 | 1–2 weeks | Week 6 |
| Door displays and mounts | Week 6 | 4–6 weeks (import) | Week 13, before integration and UAT (weeks 15–18) |
| Network points and PoE | Week 4 (after survey) | 2 weeks, with the kiosk cabling | Week 8 |

## 4. Decisions for the Head of IT

| Decision | Choices | Recommendation |
|---|---|---|
| Door displays | None · A (10 rooms) · B (21 rooms) | A — **approved by HOD IT on 11 Dec 2026** |
| Room list for A | By the criteria above · a list from the clinics | Criteria, confirmed by the clinic heads |
| PoE for displays | Existing PoE switches · injectors · a PoE switch per clinic | Decided at the survey |
| Scanner model | Any 2D USB-HID scanner with stand | One model for all six and the spare |
| Installation | Cabling vendor · IT unit | Cabling vendor, with the kiosk cabling in weeks 4–8 |

Related: [spec/02 §10](../spec/02-queue-algorithm.md) (arrival gate), [spec/06](../spec/06-screens.md) (SCR-21 counter arrival, door display), [source/hod-it-direction-2026-12-10](../source/hod-it-direction-2026-12-10.md).
