package my.gov.moh.hqs.core.payment;

import tools.jackson.databind.ObjectMapper;
import my.gov.moh.hqs.core.admin.IssuingLocation;
import my.gov.moh.hqs.core.admin.NumberingService;
import my.gov.moh.hqs.core.admin.TicketSeries;
import my.gov.moh.hqs.core.queue.QueueQueries;
import my.gov.moh.hqs.core.shared.audit.AuditService;
import my.gov.moh.hqs.core.shared.config.HqsProperties;
import my.gov.moh.hqs.core.shared.security.Actor;
import my.gov.moh.hqs.core.shared.web.ApiException;
import my.gov.moh.hqs.core.visit.Appointment;
import my.gov.moh.hqs.core.visit.Patient;
import my.gov.moh.hqs.core.visit.TokenService;
import my.gov.moh.hqs.core.visit.Visit;
import my.gov.moh.hqs.core.visit.VisitRepositories;
import my.gov.moh.hqs.core.visit.VisitService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * Self-check-in with payment (docs/spec/13). The QMS orchestrates: eligibility, HIS-01 to open the encounter and learn
 * the fee, iPayment for the money, the signed callback confirmed by a re-query, HIS-02 for the receipt, then the
 * ordinary check-in that issues the number. A paid patient is never left without a number: when HIS-02 fails the
 * number is still issued and the record is retried.
 */
@Service
public class PaymentService {

    private static final Logger log = LoggerFactory.getLogger(PaymentService.class);
    private static final List<PaymentIntent.State> OPEN = List.of(PaymentIntent.State.PENDING, PaymentIntent.State.PAID, PaymentIntent.State.RECORD_FAILED);

    private final PaymentRepositories.Intents intents;
    private final VisitService visits;
    private final VisitRepositories.Patients patients;
    private final VisitRepositories.Visits visitRepo;
    private final NumberingService numbering;
    private final HisApiClient his;
    private final IpaymentGateway gateway;
    private final TokenService tokens;
    private final QueueQueries queries;
    private final AuditService audit;
    private final HqsProperties props;
    private final ObjectMapper mapper;
    private final TransactionTemplate tx;
    private final Clock clock;

    public PaymentService(PaymentRepositories.Intents intents, VisitService visits, VisitRepositories.Patients patients, VisitRepositories.Visits visitRepo,
                          NumberingService numbering, HisApiClient his, IpaymentGateway gateway, TokenService tokens, QueueQueries queries,
                          AuditService audit, HqsProperties props, ObjectMapper mapper, TransactionTemplate tx, Clock clock) {
        this.intents = intents;
        this.visits = visits;
        this.patients = patients;
        this.visitRepo = visitRepo;
        this.numbering = numbering;
        this.his = his;
        this.gateway = gateway;
        this.tokens = tokens;
        this.queries = queries;
        this.audit = audit;
        this.props = props;
        this.mapper = mapper;
        this.tx = tx;
        this.clock = clock;
    }

    // ---- start (API-D10) -------------------------------------------------------------------------------------

    /**
     * "Daftar & bayar" at a location with self-payment on. Returns the open intent when one exists for the patient
     * today (idempotent), a number at once when the fee is zero, or a PENDING intent with the iPayment page.
     */
    @Transactional
    public PaymentIntent start(UUID patientId, String locationCode, String language, Set<String> declared, Visit.Channel channel, Actor actor) {
        return start(patientId, locationCode, language, declared, channel, actor, null);
    }

    /** {@code groupOfVisitId}: the family member's visit this one joins at check-in (REQ-62). */
    @Transactional
    public PaymentIntent start(UUID patientId, String locationCode, String language, Set<String> declared, Visit.Channel channel, Actor actor,
                               UUID groupOfVisitId) {
        IssuingLocation loc = numbering.location(locationCode).orElseThrow(() -> ApiException.notFound("issuing location " + locationCode));
        if (!loc.isSelfPaymentEnabled()) {
            throw ApiException.conflict("SELF_PAYMENT_OFF", "Self-payment is not switched on at " + locationCode);
        }
        Patient p = patients.findById(patientId).orElseThrow(() -> ApiException.notFound("patient"));
        LocalDate today = LocalDate.now(clock);
        Instant now = Instant.now(clock);

        Optional<Visit> open = visitRepo.findOpen(p.getId(), props.getFacility(), today);
        if (open.isPresent() && open.get().getStatus() != Visit.Status.PLANNED) {
            Visit v = open.get();
            throw ApiException.conflict("ALREADY_CHECKED_IN", "A visit already exists today; ticket " + v.getTicketNo())
                    .with("tracker_token", tokens.issueForVisit(v.getId(), today, channel.name())).with("ticket", v.getTicketNo());
        }
        Optional<PaymentIntent> existing = intents.findFirstByPatientIdAndServiceDateAndStateInOrderByCreatedAtDesc(patientId, today, OPEN);
        if (existing.isPresent() && !(existing.get().isPending() && expired(existing.get(), now))) {
            return existing.get();
        }

        VisitService.Identified id = visits.identify(p.getMrn(), null, locationCode, declared);
        if (id.appointmentsToday().isEmpty()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "No appointment today; please go to the counter");
        }
        if (!id.eligible()) {
            throw new ApiException(HttpStatus.TOO_EARLY, "BEFORE_WINDOW", "Check-in opens later").with("opens_at", String.valueOf(id.opensAt()));
        }
        Appointment first = id.appointmentsToday().get(0);

        HisApiClient.OpenEncounter enc = his.openEncounter(new HisApiClient.OpenEncounterRequest(p.getMrn(), first.getHisApptId(),
                "qms-enc-" + patientId + "-" + today));
        if (enc.reasonCode() != null) {
            throw ApiException.conflict("COUNTER_REQUIRED", enc.reason() == null ? enc.reasonCode() : enc.reason()).with("reason", enc.reasonCode());
        }
        if (enc.paymentCategory() != null && !props.getPayment().getSelfServiceCategories().contains(enc.paymentCategory())) {
            throw ApiException.conflict("COUNTER_REQUIRED", "Payment category " + enc.paymentCategory() + " is handled at the counter")
                    .with("reason", "PAYMENT_CATEGORY").with("payment_category", enc.paymentCategory());
        }

        PaymentIntent intent = new PaymentIntent(props.getFacility(), patientId, today, locationCode, language, channel.name(),
                actor == null ? null : actor.id(), declared, first.getHisApptId(), enc, now);
        intent.linkGroup(groupOfVisitId);
        if (intent.isExempt()) {
            intent.notRequired(now);
            intents.save(intent);
            checkIn(intent, actor, now);
            audit.record(actor, "payment.exempt", "payment_intent", intent.getId().toString(), null,
                    Map.of("encounter", String.valueOf(enc.encounterId()), "category", String.valueOf(enc.paymentCategory())));
            return intents.save(intent);
        }
        IpaymentGateway.Created created = gateway.create(new IpaymentGateway.CreateRequest(intent.getId().toString(), intent.getAmount(),
                "HSI " + today + " bil " + enc.billId(), returnUrl(intent.getId()), callbackUrl())); // bill reference, never the MRN (docs/spec/13 §10)
        intent.pending(created.gatewayRef(), created.payUrl(), now.plus(Duration.ofMinutes(props.getPayment().getTimeoutMin())), now);
        audit.record(actor, "payment.start", "payment_intent", intent.getId().toString(), null,
                Map.of("amount", intent.getAmount().toPlainString(), "gateway_ref", created.gatewayRef(), "encounter", String.valueOf(enc.encounterId())));
        return intents.save(intent);
    }

    private boolean expired(PaymentIntent i, Instant now) {
        return i.getExpiresAt() != null && now.isAfter(i.getExpiresAt());
    }

    private String returnUrl(UUID intentId) {
        return props.getPublicBaseUrl().replaceAll("/+$", "") + "/api/v1/public/payments/" + intentId + "/return";
    }

    private String callbackUrl() {
        return props.getPayment().getCallbackBaseUrl().replaceAll("/+$", "") + "/api/v1/payments/ipayment/callback";
    }

    // ---- callback and settlement (API-X01) ----------------------------------------------------------------------

    public record Callback(String gatewayRef, String ref, String status, BigDecimal amount, String paidAt) {
    }

    /** The gateway's signed notification. Verified, then confirmed by a re-query: the browser return is never trusted. */
    @Transactional
    public PaymentIntent onCallback(String rawBody, String signature) {
        if (!gateway.verify(rawBody, signature)) {
            throw ApiException.forbidden("Callback signature does not match");
        }
        Callback cb;
        try {
            cb = mapper.readValue(rawBody, Callback.class);
        } catch (Exception e) {
            throw ApiException.validation("Callback body is not valid JSON");
        }
        PaymentIntent intent = intents.findByGatewayRef(cb.gatewayRef()).orElseThrow(() -> ApiException.notFound("payment " + cb.gatewayRef()));
        if (!intent.isPending()) {
            return intent; // repeated callback: nothing to do (EC-28)
        }
        return settle(intent, Actor.system());
    }

    /** Re-queries the gateway and completes or fails a PENDING intent. */
    @Transactional
    public PaymentIntent settle(PaymentIntent intent, Actor actor) {
        // lock the row and re-read it: a concurrent callback, kiosk poll or sweep waits here and then sees it settled
        intent = intents.lockById(intent.getId()).orElse(intent);
        if (!intent.isPending()) {
            return intent;
        }
        Instant now = Instant.now(clock);
        IpaymentGateway.Status st = gateway.query(intent.getGatewayRef());
        if (st.state() == IpaymentGateway.PaymentState.PAID && !amountMatches(intent, st)) {
            // the gateway reports a different amount or currency than the HIS bill: never issue a number on it
            audit.record(actor, "payment.amount_mismatch", "payment_intent", intent.getId().toString(), null,
                    Map.of("expected", intent.getAmount().toPlainString() + " " + intent.getCurrency(),
                            "reported", String.valueOf(st.amount()) + " " + String.valueOf(st.currency())));
            log.warn("payment {} amount mismatch: expected {} {}, gateway {} {}", intent.getId(), intent.getAmount(), intent.getCurrency(),
                    st.amount(), st.currency());
            intent.fail(PaymentIntent.State.FAILED, now);
            return intents.save(intent);
        }
        switch (st.state()) {
            case PAID -> {
                intent.paid(st.paidAt() != null ? st.paidAt() : now, now);
                audit.record(actor, "payment.paid", "payment_intent", intent.getId().toString(), null,
                        Map.of("gateway_ref", intent.getGatewayRef(), "amount", intent.getAmount().toPlainString()));
                record(intent, actor, now);
                checkIn(intent, actor, now);
            }
            case FAILED -> intent.fail(PaymentIntent.State.FAILED, now);
            case CANCELLED -> intent.fail(PaymentIntent.State.CANCELLED, now);
            case PENDING -> {
                if (expired(intent, now)) {
                    intent.fail(PaymentIntent.State.EXPIRED, now);
                }
            }
        }
        return intents.save(intent);
    }

    /** A PAID status counts only for the billed amount and currency (when the gateway reports them). */
    static boolean amountMatches(PaymentIntent intent, IpaymentGateway.Status st) {
        boolean amountOk = st.amount() == null || st.amount().compareTo(intent.getAmount()) == 0;
        boolean currencyOk = st.currency() == null || st.currency().equalsIgnoreCase(intent.getCurrency());
        return amountOk && currencyOk;
    }

    /** HIS-02: the payment and its official receipt. A failure leaves RECORD_FAILED for the retry sweep. */
    private void record(PaymentIntent intent, Actor actor, Instant now) {
        try {
            HisApiClient.RecordedPayment rec = his.recordPayment(intent.getHisBillId(), new HisApiClient.RecordPaymentRequest(
                    intent.getGatewayRef(), intent.getAmount(), intent.getPaidAt(), "qms-pay-" + intent.getId()));
            intent.recorded(rec.receiptNo(), now);
            audit.record(actor, "payment.recorded", "payment_intent", intent.getId().toString(), null,
                    Map.of("receipt_no", rec.receiptNo(), "bill", String.valueOf(intent.getHisBillId())));
        } catch (RuntimeException e) {
            intent.recordFailed(e.getMessage(), now);
            log.warn("HIS-02 failed for intent {} (attempt {}): {}", intent.getId(), intent.getAttempts(), e.getMessage());
        }
    }

    /** The ordinary check-in, flagged self-paid so the journey skips the registration counter (docs/spec/13 §2). */
    private void checkIn(PaymentIntent intent, Actor actor, Instant now) {
        if (intent.getVisitId() != null) {
            return;
        }
        VisitService.CheckInResult r = visits.checkIn(new VisitService.CheckInCommand(intent.getPatientId(), Visit.Channel.valueOf(intent.getChannel()),
                Visit.Presence.PHYSICAL, intent.getLanguage(), false, null, null, actor == null ? Actor.system() : actor, intent.getLocationCode(), null,
                intent.declared(), true, intent.getHisEncounterId(), intent.getGroupVisitId()));
        intent.attachVisit(r.visit().getId(), now);
    }

    // ---- cancel, poll, sweep -------------------------------------------------------------------------------------

    @Transactional
    public PaymentIntent cancel(UUID intentId, Actor actor) {
        PaymentIntent intent = intents.findById(intentId).orElseThrow(() -> ApiException.notFound("payment"));
        if (intent.isPending()) {
            gateway.cancel(intent.getGatewayRef());
            intent.fail(PaymentIntent.State.CANCELLED, Instant.now(clock));
            audit.record(actor, "payment.cancel", "payment_intent", intent.getId().toString(), null, Map.of());
            intents.save(intent);
        }
        return intent;
    }

    @Transactional
    public PaymentIntent get(UUID intentId) {
        return intents.findById(intentId).orElseThrow(() -> ApiException.notFound("payment"));
    }

    /** Re-queries PENDING intents (callback missed, EC-28) and retries HIS-02 for RECORD_FAILED ones. */
    @Scheduled(fixedDelayString = "${hqs.payment.requery-sec:30}000", initialDelayString = "15000")
    public void sweep() {
        for (PaymentIntent i : intents.findByStateIn(List.of(PaymentIntent.State.PENDING))) {
            tx.executeWithoutResult(s -> intents.findById(i.getId()).ifPresent(fresh -> settle(fresh, Actor.system())));
        }
        for (PaymentIntent i : intents.findByStateIn(List.of(PaymentIntent.State.RECORD_FAILED))) {
            if (i.getAttempts() >= props.getPayment().getMaxAttempts()) {
                continue; // alerted through the monitor; the counter settles it (docs/spec/13 §6)
            }
            tx.executeWithoutResult(s -> intents.findById(i.getId()).ifPresent(fresh -> {
                record(fresh, Actor.system(), Instant.now(clock));
                intents.save(fresh);
            }));
        }
    }

    // ---- views -------------------------------------------------------------------------------------------------

    @Transactional
    public PaymentViews.SelfCheckInResponse view(PaymentIntent intent) {
        PaymentViews.PaymentView payment = paymentView(intent);
        if (intent.getVisitId() == null) {
            return new PaymentViews.SelfCheckInResponse(payment, null, null, null, null, null, null, null, null, null);
        }
        Visit v = visits.get(intent.getVisitId());
        // derived per intent: the kiosk polls every 2 s, and each poll must not store a new tracker secret
        String token = tokens.derivedVisitToken("payment|" + intent.getId(), v.getId(), v.getServiceDate(), intent.getChannel());
        PaymentViews.SeriesRef series = numbering.series(v.getSeriesCode()).map(PaymentService::seriesRef).orElse(null);
        return new PaymentViews.SelfCheckInResponse(payment, v.getId(), v.getTicketNo(), queries.journeyView(v.getId(), v.getLanguage()), token,
                tokens.trackerUrl(token), v.getOpenedAt(), series, v.getPriorityCategory(), visits.groupView(v, null, intent.getChannel()));
    }

    public PaymentViews.PaymentView paymentView(PaymentIntent i) {
        return new PaymentViews.PaymentView(i.getId(), i.getState().name(), i.getAmount(), i.getCurrency(), i.isExempt(), i.getPayUrl(), i.getPayUrl(),
                i.getExpiresAt(), i.getPaidAt(), i.getReceiptNo(), i.getPaymentCategory());
    }

    /** Where the phone goes after the hosted page: the tracker when a number exists, else the patient app with the state. */
    @Transactional
    public String returnTarget(UUID intentId) {
        PaymentIntent intent = get(intentId);
        if (intent.isPending()) {
            intent = settle(intent, Actor.system());
        }
        if (intent.getVisitId() != null) {
            Visit v = visits.get(intent.getVisitId());
            return tokens.trackerUrl(tokens.derivedVisitToken("payment|" + intent.getId(), v.getId(), v.getServiceDate(), intent.getChannel()));
        }
        return props.getPublicBaseUrl().replaceAll("/+$", "") + "/?payment=" + intent.getState().name().toLowerCase();
    }

    private static PaymentViews.SeriesRef seriesRef(TicketSeries s) {
        return new PaymentViews.SeriesRef(s.code(), s.getNameBm(), s.getNameEn(), s.getCountersBm(), s.getCountersEn());
    }

}
