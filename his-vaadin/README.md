# QMS screens inside HIS@KKM (Vaadin 7)

How the staff and admin screens are added to the HIS (ADR-0003, ADR-0017) using `qms-client`, and where they mount in the HIS code found by the survey of 6 Dec 2026. This folder holds the **sample** view only; the real screens live in the HIS repository (`C:\hsi\hiskkm`, module `hiskkm-dashboard`) and are built by its Maven build.

## Dependency

Add to `hiskkm-dashboard/pom.xml` (Java 8 compatible; brings only Gson, which the HIS already ships):

```xml
<dependency>
  <groupId>my.gov.moh.hqs</groupId>
  <artifactId>qms-client</artifactId>
  <version>0.1.0-SNAPSHOT</version>
</dependency>
```

Publish `qms-client` to the team's Maven repository from `backend/` with `mvn -pl qms-client deploy`, or install it locally with `mvn -pl qms-client install`.

## Configuration in the HIS

- One `spp_integration` row with `int_code = 'QMS'`: `int_ip` = QMS base URL (for example `https://qms.hsi.local/api/v1`), `int_pwd` = the service token issued by the QMS admin, `active_status = 'Y'`. Read it through `IntegrationUtil` like the other integrations.
- The acting user and location come from the Vaadin session the HIS already keeps: `useridDetail.uid_userid` and `sessionLocation` (set in `LoginView`). Map `sessionLocation` to a QMS service point id (for example `ORT-R3`) through a small table or the station admin screen.

## Mount points (from the survey)

| Screen | Where in the HIS |
|---|---|
| Call panel (SCR-11) | A new card in `PatientDashboardView`'s `dashboardPanels` grid, or the `PatientHeader` bar; `Call next` buttons on `TodayEncounterView` / `TodayAppointmentView` worklists |
| Counter console (SCR-12) | New View registered through `ref_main_menu` + `main_menu_access` rows |
| Pharmacy console (SCR-13) | Beside `PharmacyOrderList` |
| Dashboard, reports, monitor, rules, notifications (SCR-16..20) | New Views registered through `ref_main_menu` |

Live refresh: the HIS does not enable Vaadin `@Push`, so screens call `UI.getCurrent().setPollInterval(3000)` and re-read the queue on each poll (see the sample). Put new logic in subclasses, never in the generated `@DesignRoot` classes.

## Sample

[`src/main/java/my/gov/moh/hiskkm/qms/QmsCallPanel.java`](src/main/java/my/gov/moh/hiskkm/qms/QmsCallPanel.java) is a self-contained Vaadin 7 component: it shows the station's queue, calls next, recalls, skips and completes, and passes the HIS user and location on every call. It compiles against Vaadin 7.6.5 and `qms-client`; it is not part of the `backend/` build.

## Outbox and visit-link tables (ADR-0017)

The same HIS release adds `his_qms_mirth` (outbox written at the capture points in `AppReservationsFacade`, `PatientEncounterProcess`, `CreateLabOrderProcessRemote`, `CreateOrderMedProcessRemote`, `BillDetailDB`, `BillPaymentDB`) and `qms_visit_link` (written by `his-adapter`, read by the screens to show the ticket instead of the manual `qms_no`). Column definitions: `docs/spec/05-his-integration.md` §3–4.
