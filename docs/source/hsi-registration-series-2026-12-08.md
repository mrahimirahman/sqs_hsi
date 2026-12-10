# HSI registration ticket series ("Pangkal"), as practised today

**Source:** photo of the laminated card at the HSI main registration counters, shared by the project lead on 8 December 2026.
**Transcribed:** 8 December 2026. Spelling, codes and grouping are kept as printed. A handwritten note on the card, with a staff name and a personal phone number, is deliberately not transcribed (PDPA).
**Used by:** [spec/02 §8](../spec/02-queue-algorithm.md#8-ticket-numbering-and-series), [ADR-0018](../adr/0018-ticket-series-per-issuing-location.md), REQ-38.

## The three series

| Series (pangkal) | Counters | Note printed on the card | Who takes this series |
|---|---|---|---|
| **Pangkal No 1 (A)** | Kaunter 1–4 | "Lepas no masuk kaunter ikut no giliran" (after taking a number, go to the counter in number order) | Departments listed below |
| **Pangkal No 2 (B)** | Kaunter 5–7 | "Dental terus daftar bawah" (dental patients register directly downstairs) | Departments listed below |
| **Pangkal No 3 (C)** | Kaunter 8–10 | "Ada sticker pada kad kuning" (a sticker on the yellow card) | Priority groups listed below, whatever their department |

## Pangkal 1 (A), counters 1–4

- ORTHO / WOUND / STO / SPINE / SPORT INJECTION / XOA
- SURGICAL / SFUC / SURGEON / PLASTIK / UROLOGY / ERCP / SCOPE / BREAST / EUS
- BURN UNIT
- FISIO / REHAB / OCT / OCC
- DIET / NUTRITION
- ONCO / CT-SIMULASI / CHEMO / DAYCARE / RADIOTERAPI / DC / PDC
- OPHTAL
- KULIT / DERM / SKIN / PHOTO THERAPY

## Pangkal 2 (B), counters 5–7

- PEADS / KANAK2 / MOC / DMC / CDC / NEONATE / RENAL / NEURO PEADS
- ENT / SPEECH / AUDIO / BSER (BABY) / ORAL
- IMC / MEDICAL / MOPD / GASTRO / CARDIO / GERI
- MTAC
- XRAY / RADIOLOGI / CT-SCAN / MAMOGRAM / MRI
- HEMODIALISIS / CAPD / NEPHRO
- SCOG / O&G / GYNAE
- PAC / BIUS / ANAEST / PAIN / APS
- PSY / KAUNSELING
- TCM
- WARD REVIEW / CHEST PAIN (under IMC)
- Not here: DENTAL registers directly at the dental registration downstairs.

## Pangkal 3 (C), counters 8–10: priority groups

| Group on the card | Proof required at the counter | What the HIS already holds (code survey, 8 Dec 2026) |
|---|---|---|
| WARGA EMAS (WE) | Blue IC (Malaysian citizen), aged 60 and above | `CommonUtil.CheckWargaEmas`: age ≥ 60, `nation_code` = MYS, and `occupation_code` is not the pension code |
| OKU | OKU card only | `persons.person_is_oku` |
| PESARA (P) | Pensioner card only | `persons.occupation_code` = pension code; entitlement `PE` / `PE2` |
| PENDERMA DARAH (PD) | Blood donation book | Nothing per patient; must be verified at the counter |

## Observations for the design

1. The letter identifies a **counter group**, not a priority level. "P" on this card means *pesara*, a member of series C, not a separate prefix.
2. Priority is given by **dedicated counters**, not by weighting inside one queue.
3. Series are chosen by **department first, priority group overrides**. A senior citizen with an orthopaedic appointment takes C, not A.
4. One department, dental, does not issue a number at this location at all. Locations can differ, which is the "customise by location" requirement.
5. The yellow-card sticker is today's manual marker of verified priority. With the QMS, HIS data replaces it for WE, OKU and PESARA, and the counter still checks the donor book for PD.
