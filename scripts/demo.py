#!/usr/bin/env python3
"""Walking-skeleton demo (docs/plan/01-walking-skeleton.md §6), driven over HTTP.

Prerequisites: infra running (docker compose -f infra/docker-compose.yml up -d), qms-core on :8080 (profile dev),
his-adapter on :8081 (profile mock), optionally notification-worker on :8082. Other ports: set QMS_CORE_URL and
QMS_ADAPTER_URL (base URLs without /api/v1).

    python scripts/demo.py            # full flow with two patients
    python scripts/demo.py --reset    # only replay the HIS scenario (patients + appointments)
"""
import json
import os
import sys
import time
import urllib.error
import urllib.request
import uuid

# Override when the default ports are taken: QMS_CORE_URL=http://localhost:8090 QMS_ADAPTER_URL=http://localhost:8091
CORE = os.environ.get("QMS_CORE_URL", "http://localhost:8080").rstrip("/") + "/api/v1"
ADAPTER = os.environ.get("QMS_ADAPTER_URL", "http://localhost:8081").rstrip("/")
KIOSK_KEY = "dev-kiosk-1"


if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")  # Windows consoles default to a legacy code page


def call(method, url, body=None, headers=None):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header("Content-Type", "application/json")
    req.add_header("Accept", "application/json")
    for k, v in (headers or {}).items():
        req.add_header(k, v)
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            raw = r.read().decode()
            return r.status, (json.loads(raw) if raw else None)
    except urllib.error.HTTPError as e:
        raw = e.read().decode()
        try:
            return e.code, json.loads(raw)
        except json.JSONDecodeError:
            return e.code, raw


def step(title):
    print(f"\n=== {title}")


def staff_token(username, roles, stations):
    s, body = call("POST", f"{CORE}/auth/dev-login", {"username": username, "roles": roles, "station_ids": stations})
    assert s == 200, body
    return {"Authorization": "Bearer " + body["access_token"], "X-Acting-User": username}


def kiosk_check_in(mrn):
    # the HIS events travel through RabbitMQ; right after a cold start the patient may not be in the core yet
    for attempt in range(6):
        s, ident = call("POST", f"{CORE}/device/kiosk/identify", {"mrn": mrn}, {"X-Device-Key": KIOSK_KEY})
        if s == 200 and ident.get("appointments_today"):
            break
        time.sleep(2.0)
    assert s == 200, ident
    print(f"identified {ident['patient']['masked_name']} ({mrn}), {len(ident['appointments_today'])} appointment(s), eligible={ident['eligible']}")
    s, visit = call("POST", f"{CORE}/device/kiosk/check-in", {"identify_ref": ident["identify_ref"], "language": "ms", "print": True},
                    {"X-Device-Key": KIOSK_KEY, "Idempotency-Key": str(uuid.uuid4())})
    if s == 409:
        print(f"already checked in today: ticket {visit.get('ticket')} (409 {visit.get('code')})")
        return None
    assert s == 201, visit
    print(f"ticket {visit['ticket']}  tracker {visit['tracker_url']}")
    for st in visit["journey"]:
        print(f"   {st['seq']}. {st['station']['name']}  {st['status']}  {st.get('hint') or ''}")
    return visit


def main():
    reset_only = "--reset" in sys.argv
    step("1. HIS mock: register patients and today's appointments")
    s, out = call("POST", f"{ADAPTER}/mock/scenario/demo")
    assert s == 200, out
    print(f"{len(out)} events published to his.events")
    time.sleep(2.0)
    if reset_only:
        return

    step("2. Kiosk: Nur Aina (standard) checks in")
    nur = kiosk_check_in("HSI10255")
    step("3. Kiosk: Ahmad Sabri (68, elderly -> P) checks in")
    ahmad = kiosk_check_in("HSI10241")

    doctor = staff_token("drsiti", ["CLINIC"], ["CLN-ORT"])
    doctor["X-Acting-Location"] = "ORT-R3"
    step("4. Room 3: call next -> the priority patient is first (weight 2.0 x wait beats 1.0 x wait)")
    # Both joined seconds apart; let them wait a moment so Ahmad's doubled wait clearly exceeds Nur Aina's (spec/02 §3).
    time.sleep(3.0)
    s, body = call("POST", f"{CORE}/staff/service-points/ORT-R3/call-next", {}, {**doctor, "Idempotency-Key": str(uuid.uuid4())})
    assert s == 200, body
    called = body["entry"]
    print(f"called {called['ticket']} ({called['category']}) to {called['service_point']['label']}")
    if nur:
        s, track = call("GET", f"{CORE}/public/visits/{nur['tracker_token']}")
        cur = track.get("current") or {}
        print(f"Nur Aina's tracker: {cur.get('ahead')} ahead, ~{cur.get('estimate_min')} min, now calling {cur.get('now_calling')}")

    step("5. Done -> call next -> done")
    s, body = call("POST", f"{CORE}/staff/entries/{called['entry_id']}/serve-complete", {}, doctor)
    assert s == 200, body
    s, body = call("POST", f"{CORE}/staff/service-points/ORT-R3/call-next", {}, doctor)
    assert s == 200, body
    second = body["entry"]
    print(f"called {second['ticket']} ({second['category']})")
    s, body = call("POST", f"{CORE}/staff/entries/{second['entry_id']}/serve-complete", {}, doctor)
    assert s == 200, body
    print("both consultations complete")

    step("6. HIS mock: prescription for Khairul (checked in next) -> pharmacy auto-queue")
    khairul = kiosk_check_in("HSI10266")
    s, body = call("POST", f"{CORE}/staff/service-points/ORT-R3/call-next", {}, doctor)
    assert s == 200, body
    s, out = call("POST", f"{ADAPTER}/mock/emit/rde", {"mrn": "HSI10266", "items": 3})
    assert s == 200, out
    time.sleep(1.5)
    call("POST", f"{CORE}/staff/entries/{body['entry']['entry_id']}/serve-complete", {}, doctor)
    pharmacist = staff_token("ph1", ["PHARMACY"], ["PHM-OP"])
    pharmacist["X-Acting-Location"] = "PHM-C2"
    s, q = call("GET", f"{CORE}/staff/stations/PHM-OP/queue", None, pharmacist)
    entry = next((e for e in q["entries"] if e["ticket"] == (khairul or {}).get("ticket")), None)
    assert entry, q
    print(f"pharmacy has {entry['ticket']} in stage {entry['pharmacy_stage']} (eligible={entry['eligible']})")
    for stage in ("PREPARATION", "READY"):
        s, body = call("POST", f"{CORE}/staff/pharmacy/entries/{entry['entry_id']}/stage", {"stage": stage}, pharmacist)
        assert s == 200, body
    s, body = call("POST", f"{CORE}/staff/service-points/PHM-C2/call-next", {}, pharmacist)
    assert s == 200, body
    print(f"called {body['entry']['ticket']} to Counter 2")
    call("POST", f"{CORE}/staff/entries/{body['entry']['entry_id']}/serve-start", {}, pharmacist)
    call("POST", f"{CORE}/staff/entries/{body['entry']['entry_id']}/serve-complete", {}, pharmacist)
    if khairul:
        s, track = call("GET", f"{CORE}/public/visits/{khairul['tracker_token']}")
        print(f"Khairul's visit: {track['status']}  total {((track.get('summary') or {}).get('total_min'))} min")

    step("7. Outbound rows the adapter would write to qms_visit_link")
    s, rows = call("GET", f"{ADAPTER}/mock/outbound")
    for r in rows[-6:]:
        print(f"   {r['event']:26} ticket={r['ticket_no']} station={r.get('station_code')}")

    step("8. KPI summary")
    admin = staff_token("admin1", ["ADMIN"], [])
    s, kpi = call("GET", f"{CORE}/admin/kpi/summary", None, admin)
    print(json.dumps({k: kpi[k] for k in ("date", "checked_in", "in_hospital", "done", "door_to_doctor_median_min", "pharmacy_tat_median_min")}, indent=2))


if __name__ == "__main__":
    main()
