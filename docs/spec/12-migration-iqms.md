# 12 · Transition from iQMS

**Owns:** what replacing iQMS requires (`MG-nn`, numbering kept from the SRS section 6 so the mapping survives; withdrawn items stay listed), the go-live and rollback criteria, and the discovery questions. The week-by-week runbook is [plan/03-migration-cutover.md](../plan/03-migration-cutover.md).

> **Scope change, 6 Dec 2026.** The client confirmed there is **no iQMS data migration and no constraint from the iQMS side**. Historical import, parallel run and the baseline comparison report are withdrawn. iQMS is simply switched off for each clinic when the QMS goes live there.

## 1. Context

Hospital Sultan Ismail runs iQMS today: per-station tickets, TV displays, ticket printers and a QR check on the ticket. The new QMS replaces it **clinic by clinic**. Hardware is reused where practical. A return to iQMS stays possible for a short period after each go-live as a safety net, because iQMS is still installed, not because any data moves back.

## 2. Transition requirements

| Id | Requirement | Acceptance | Status | Delivery |
|---|---|---|---|---|
| MG-01 | **Inventory for reuse.** Record the clinics and counters on iQMS, daily volumes, and the TVs, ticket printers and kiosks in use, to decide what the QMS reuses. | Inventory sheet with reuse / replace per device (OQ-13) | Settled (reduced) | Discovery |
| MG-02 | *Withdrawn 6 Dec 2026.* Historical data import as KPI baseline. | — | Withdrawn | — |
| MG-03 | **Hardware reuse.** Existing TVs, printers and kiosks are reused where they can run a Chromium browser or accept ESC/POS print jobs; others are replaced. | Device plan | Settled | Discovery |
| MG-04 | **Redirect old entry points (optional).** If iQMS QR codes or URLs are printed on posters still in use, redirect them to the QMS *Find my ticket* page during the transition; otherwise replace the posters. | Posters replaced or HTTP 301 in place | Default | Go-live |
| MG-05 | *Withdrawn 6 Dec 2026.* Parallel run with reconciliation. | — | Withdrawn | — |
| MG-06 | **Clinic-by-clinic go-live with a safety net.** Each clinic is switched on a Monday after a go/no-go review; iQMS stays installed for that clinic for four weeks and can be re-enabled within one working day if the triggers in §3 occur. | Rollback rehearsed once before the first go-live | Settled | Weeks 19–20 |
| MG-07 | **Staff and patient transition.** Staff trained on the Vaadin screens before go-live; floor assistants in the waiting area for the first week; signage in four languages explaining the single number. | Attendance list; signage installed | Default | Weeks 17–21 |
| MG-08 | **Switch off iQMS.** After every pilot clinic has been stable for four weeks, iQMS is stopped for those clinics; HSI IT decides on archiving and licences. | HOD IT sign-off | Settled | After week 24 |

## 3. Go-live and rollback (MG-06)

**Go criteria per clinic** (reviewed on the Friday before):

1. UAT signed for the clinic's screens and flows.
2. HIS integration delivering appointments, patients and prescriptions for the clinic's codes for at least five days in the UAT environment.
3. Displays and printers installed and tested in the clinic.
4. Staff trained; super-user named per shift.
5. Rollback rehearsed; iQMS left installed and documented.

**Rollback triggers** (any one, within four weeks of go-live):

- Patients cannot be called for more than 30 minutes in opening hours and the degraded modes ([09 §3](09-nfr-operations.md)) do not restore service.
- HIS data for the clinic is missing or wrong for a full session and manual work-arounds are not sustainable.
- The hospital director or HOD IT requests it.

**Rollback procedure** (RB-08): announce in the clinic; re-enable iQMS for that clinic; switch displays; counter issues iQMS tickets; QMS keeps running read-only for the clinic so KPI data is not lost; post-incident review within three working days before any re-go-live.

## 4. KPI baseline without iQMS data

The *Comparison with iQMS baseline* report is withdrawn. The QMS reports improvement against its **own first two weeks** per clinic (week 21–22 as baseline, later weeks compared), and against any figures the hospital Quality Unit already holds, entered manually as targets (OQ-11).

## 5. Discovery questions for HSI IT (feed MG-01, MG-03)

1. Clinics and counters on iQMS today; daily ticket volumes.
2. Display hardware: TV models, player devices, browser capability, network ports.
3. Printers: models, interface (USB, LAN), paper size; kiosk models.
4. Whether any posters or slips carry iQMS QR codes that patients still scan (MG-04).
5. Who can switch iQMS off per clinic, and the support contract end date (for MG-08).

---
*Requirements covered: MG-01, MG-03, MG-04, MG-06, MG-07, MG-08 (definitions); MG-02 and MG-05 withdrawn; supports REQ-31 and REQ-32.*
