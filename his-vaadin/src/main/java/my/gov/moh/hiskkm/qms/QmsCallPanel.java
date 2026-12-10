package my.gov.moh.hiskkm.qms;

import com.vaadin.server.Page;
import com.vaadin.ui.Alignment;
import com.vaadin.ui.Button;
import com.vaadin.ui.CustomComponent;
import com.vaadin.ui.HorizontalLayout;
import com.vaadin.ui.Label;
import com.vaadin.ui.Notification;
import com.vaadin.ui.Table;
import com.vaadin.ui.UI;
import com.vaadin.ui.VerticalLayout;
import my.gov.moh.hqs.client.QmsClient;
import my.gov.moh.hqs.client.QmsClientConfig;
import my.gov.moh.hqs.client.QmsClientException;
import my.gov.moh.hqs.client.QueueEntry;
import my.gov.moh.hqs.client.StaffContext;
import my.gov.moh.hqs.client.StationQueue;

import java.util.UUID;

/**
 * Sample Vaadin 7 call panel for the HIS patient-record screen (SCR-11). Java 8, no Spring.
 *
 * <pre>
 * QmsCallPanel panel = new QmsCallPanel(new QmsClientConfig(baseUrl, token), "CLN-ORT", "ORT-R3",
 *         QmsClient.staff(uidUserid, sessionLocation, "ms"));
 * dashboardPanels.addComponent(panel);
 * </pre>
 */
public class QmsCallPanel extends CustomComponent {

    private final QmsClient client;
    private final String stationId;
    private final String servicePointId;
    private final StaffContext staff;

    private final Label current = new Label("–");
    private final Label status = new Label("");
    private final Label counts = new Label("");
    private final Table queue = new Table();
    private QueueEntry currentEntry;

    public QmsCallPanel(QmsClientConfig config, String stationId, String servicePointId, StaffContext staff) {
        this.client = new QmsClient(config);
        this.stationId = stationId;
        this.servicePointId = servicePointId;
        this.staff = staff;

        current.addStyleName("h1");
        queue.addContainerProperty("Ticket", String.class, "");
        queue.addContainerProperty("Patient", String.class, "");
        queue.addContainerProperty("Category", String.class, "");
        queue.addContainerProperty("Waiting (min)", Integer.class, 0);
        queue.addContainerProperty("Status", String.class, "");
        queue.setPageLength(8);
        queue.setWidth("100%");

        Button callNext = new Button("Call next", new Button.ClickListener() {
            @Override
            public void buttonClick(Button.ClickEvent event) {
                try {
                    QueueEntry e = client.callNext(servicePointId, staff, UUID.randomUUID().toString());
                    if (e == null) {
                        Notification.show("No more tickets", Notification.Type.HUMANIZED_MESSAGE);
                    } else {
                        currentEntry = e;
                        status.setValue("Called now · shown on TV");
                    }
                    refresh();
                } catch (QmsClientException ex) {
                    fail(ex);
                }
            }
        });
        Button recall = new Button("Recall", new Button.ClickListener() {
            @Override
            public void buttonClick(Button.ClickEvent event) {
                if (currentEntry != null) {
                    try {
                        currentEntry = client.recall(currentEntry.entryId, staff, null);
                        status.setValue("Recalled · TV and push sent");
                        refresh();
                    } catch (QmsClientException ex) {
                        fail(ex);
                    }
                }
            }
        });
        Button skip = new Button("Skip", new Button.ClickListener() {
            @Override
            public void buttonClick(Button.ClickEvent event) {
                if (currentEntry != null) {
                    try {
                        client.skip(currentEntry.entryId, staff, null);
                        status.setValue("Skipped · attempt " + currentEntry.callCount + "/3");
                        currentEntry = null;
                        refresh();
                    } catch (QmsClientException ex) {
                        fail(ex);
                    }
                }
            }
        });
        Button done = new Button("Done → next station", new Button.ClickListener() {
            @Override
            public void buttonClick(Button.ClickEvent event) {
                if (currentEntry != null) {
                    try {
                        client.serveComplete(currentEntry.entryId, staff, null);
                        status.setValue("Done · moved to the next station");
                        currentEntry = null;
                        refresh();
                    } catch (QmsClientException ex) {
                        fail(ex);
                    }
                }
            }
        });
        callNext.addStyleName("primary");

        HorizontalLayout buttons = new HorizontalLayout(callNext, recall, skip, done);
        buttons.setSpacing(true);
        VerticalLayout root = new VerticalLayout(new Label("QMS queue · " + stationId), current, status, counts, buttons, queue);
        root.setSpacing(true);
        root.setMargin(true);
        root.setComponentAlignment(current, Alignment.MIDDLE_LEFT);
        setCompositionRoot(root);
        setWidth("100%");
    }

    @Override
    public void attach() {
        super.attach();
        // The HIS does not enable @Push; poll every 3 s while the panel is on screen (docs/spec/06 §6).
        UI ui = UI.getCurrent();
        if (ui != null && ui.getPollInterval() < 0) {
            ui.setPollInterval(3000);
        }
        if (ui != null) {
            ui.addPollListener(new com.vaadin.event.UIEvents.PollListener() {
                @Override
                public void poll(com.vaadin.event.UIEvents.PollEvent event) {
                    refresh();
                }
            });
        }
        refresh();
    }

    public void refresh() {
        try {
            StationQueue q = client.stationQueue(stationId, staff);
            queue.removeAllItems();
            int i = 0;
            if (q.entries != null) {
                for (QueueEntry e : q.entries) {
                    String patient = e.patient == null ? "" : e.patient.name + " · " + e.patient.age + " yrs | " + e.patient.sex + " | " + e.patient.mrn;
                    queue.addItem(new Object[]{e.ticket, patient, e.category, e.waitingMin, e.eligible ? "Waiting" : e.reason}, i++);
                }
            }
            if (q.counts != null) {
                counts.setValue("Waiting " + q.counts.waiting + " · Called " + q.counts.called + " · Done " + q.counts.done + " · No-show " + q.counts.noShow);
            }
            if (q.nowCalling != null && q.nowCalling.length > 0) {
                current.setValue(q.nowCalling[0].ticket);
            } else if (currentEntry == null) {
                current.setValue("–");
            }
        } catch (QmsClientException ex) {
            counts.setValue("QMS unreachable: " + ex.getDetail());
        }
    }

    private void fail(QmsClientException ex) {
        Notification.show(ex.getCode(), ex.getDetail(), Notification.Type.WARNING_MESSAGE);
        Page.getCurrent().getJavaScript().execute("console.warn('QMS " + ex.getCode() + "')");
    }
}
