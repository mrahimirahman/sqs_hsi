# Documentation guide

How the documents in this folder are organised, how identifiers work, and how to check the set is consistent.

## Folders

| Folder | Purpose | Owner of... |
|---|---|---|
| `spec/` | What the system does and how it behaves. Numbered files, read in order. | requirements, model, rules, API, screens |
| `adr/` | Architecture Decision Records. One decision per file, never edited after acceptance; superseded by a new ADR. | the *why* |
| `plan/` | How and when it gets built: skeleton, roadmap, migration runbook, environments, backlog. | sequencing and estimates |
| `source/` | Exported upstream documents (SRS, technical architecture, man-day sheet). Read-only inputs. | the client's wording |
| `bm/` | Bahasa Melayu mirror of `spec/` and `plan/`, same filenames. Produced after English sign-off. | translation only |

**Ownership rule.** Each fact is *defined* in exactly one file and *referenced* everywhere else by identifier:

- States and entities: `spec/01-domain-model.md`
- Ordering, numbering and timing constants: `spec/02-queue-algorithm.md`
- Journey rule types and configuration: `spec/03-journey-rules.md`
- Endpoints and events: `spec/04-api.md`
- Notification constants and templates: `spec/07-notifications.md`
- Screens only *reference* the above: `spec/06-screens.md`

## Identifier scheme

| Prefix | Meaning | Defined in | Example |
|---|---|---|---|
| `REQ-nn` | Provisional functional requirement (until SRS `FR-nn` is reconciled) | `spec/00-overview.md` §5 | REQ-07 |
| `FR-nn`, `NFR-nn`, `MG-nn` | SRS requirement numbers, used once `source/` is populated | SRS | FR-12 |
| `NFR-nn` (provisional) | Non-functional requirement | `spec/09-nfr-operations.md` | NFR-03 |
| `MG-nn` | Migration requirement (numbering follows the SRS section 6) | `spec/12-migration-iqms.md` | MG-04 |
| `SCR-nn` | Prototype screen | `spec/06-screens.md` | SCR-11 |
| `API-Xnn` | Endpoint; X = P public, D device, S staff, A admin, I integration | `spec/04-api.md` | API-S03 |
| `EV-nn` | Server-Sent Event type | `spec/04-api.md` §6 | EV-04 |
| `MSG-nn` | RabbitMQ canonical message topic | `spec/05-his-integration.md` | MSG-03 |
| `EC-nn` | Edge case with a decided default | `spec/10-edge-cases.md` | EC-05 |
| `OQ-nn` | Open question with an owner | `spec/10-edge-cases.md` | OQ-02 |
| `ADR-nnnn` | Architecture decision | `adr/` | ADR-0006 |
| `T-nn` | Acceptance test (skeleton) | `plan/01-walking-skeleton.md` | T-07 |
| `CONST_NAME` | Named constant (upper snake case) | `spec/02`, `spec/03`, `spec/07` | MAX_CALLS |

Rules:

1. An identifier is defined once, as the first cell of a table row or a heading, and referenced everywhere else in plain text. Cross-reference tables (such as `spec/11-traceability.md`) write the id in their first cell as a link to the defining file, for example `[REQ-07](spec/00-overview.md)`, so the checks below do not count them as definitions.
2. Never renumber. Retire an identifier by marking it *Withdrawn* with a pointer to its replacement.
3. Constants are referenced by name in prose (`MAX_CALLS`), never by value, so a change is made in one place.

## Status legend

Used in requirement, edge-case and backlog tables.

| Status | Meaning |
|---|---|
| **Settled** | Decided in the design artifacts or an ADR. |
| **Default** | Our proposed behaviour; stands unless the client objects during discovery. |
| **Open** | Needs an answer from a named owner; tracked as `OQ-nn`. |
| **Skeleton** / **Pilot** / **Later** | Delivery tag: in the walking skeleton, in the 24-week pilot, or a later phase. |

## Verification commands

Run from the repository root in Git Bash. All should print nothing (or only the summary line) when the set is consistent.

```bash
# 1. Every referenced identifier has exactly one definition.
#    Definitions are rows whose FIRST table cell is the id: "| REQ-07 |" at line start.
for p in REQ SCR EC OQ EV MSG T; do
  grep -rhoE "\b$p-[0-9]{2,3}\b" docs/spec docs/plan docs/adr | sort -u | while read id; do
    n=$(grep -rE "^\| *$id *\|" docs/spec docs/plan | wc -l)
    [ "$n" -eq 1 ] || echo "$id defined $n times"
  done
done
grep -rhoE "\bAPI-[PDSAI][0-9]{2}\b" docs | sort -u | while read id; do
  n=$(grep -rE "^\| *$id *\|" docs/spec | wc -l); [ "$n" -eq 1 ] || echo "$id defined $n times"; done
grep -rhoE "\bADR-[0-9]{4}\b" docs | sort -u | while read id; do
  ls docs/adr/${id#ADR-}-*.md >/dev/null 2>&1 || echo "$id has no file"; done

# 2. Every relative markdown link resolves.
grep -rnoE "\]\(([^)#]+\.md)(#[^)]*)?\)" docs README.md | sed -E 's/\]\(([^)#]+)(#[^)]*)?\)/\1/' | while IFS=: read f l t; do
  d=$(dirname "$f"); [ -f "$d/$t" ] || echo "$f:$l broken link $t"; done

# 3. Constants are defined once (as a table row) and otherwise referenced by name.
for c in CHECK_IN_WINDOW_MIN MAX_CALLS CALL_TIMEOUT_MIN FIVE_LEFT_THRESHOLD HOLD_ON HOLD_OFF MAX_HOLD_MIN WEIGHT_STANDARD WEIGHT_PRIORITY ESTIMATE_ALPHA ESTIMATE_WINDOW PROJECTION_TICK_SEC AUTO_NO_SHOW_SWEEP_SEC LATE_ARRIVAL_MIN ALERT_EVAL_SEC ALERT_CLEAR_RATIO SMS_FALLBACK_SEC SMS_MAX_CHARS REMINDER_HOUR QUIET_HOURS REMINDER_TICK_SEC ANNOUNCE_GAP_MS ANNOUNCE_MAX_AGE_SEC TOKEN_EXPIRY LOOKUP_ATTEMPTS GEOFENCE_RADIUS_M GEOFENCE_MAX_ACCURACY_M COMPANION_MAX STAFF_JWT_TTL PREDICTION_HISTORY_WEEKS PREDICTION_MIN_SAMPLES FASTING_PRIORITY_UNTIL; do
  n=$(grep -rE "^\| *\`$c\` *\|" docs/spec | wc -l); [ "$n" -eq 1 ] || echo "$c defined $n times"; done
```

## Updating the documents

1. Change the owning file first, then search for references (`grep -rn "REQ-07" docs`).
2. A behaviour change that contradicts an accepted ADR needs a new ADR that supersedes it.
3. When the English text changes, mark the matching `bm/` file with `> ⚠ Terjemahan belum dikemas kini` at the top until it is re-translated.
4. Run the verification commands before asking for review.
