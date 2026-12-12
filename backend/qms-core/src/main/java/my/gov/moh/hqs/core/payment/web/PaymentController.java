package my.gov.moh.hqs.core.payment.web;

import my.gov.moh.hqs.core.admin.NumberingService;
import my.gov.moh.hqs.core.payment.PaymentIntent;
import my.gov.moh.hqs.core.payment.PaymentService;
import my.gov.moh.hqs.core.payment.PaymentViews;
import my.gov.moh.hqs.core.shared.security.Actor;
import my.gov.moh.hqs.core.shared.web.ApiException;
import my.gov.moh.hqs.core.visit.TokenService;
import my.gov.moh.hqs.core.visit.Visit;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.net.URI;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** Self-check-in with payment: kiosk endpoints (API-D10..D12), the gateway callback (API-X01) and the phone return (API-P13). */
@RestController
@RequestMapping("/api/v1")
public class PaymentController {

    private final PaymentService payments;
    private final NumberingService numbering;
    private final TokenService tokens;

    public PaymentController(PaymentService payments, NumberingService numbering, TokenService tokens) {
        this.payments = payments;
        this.numbering = numbering;
        this.tokens = tokens;
    }

    /** {@code groupToken}: the first family member's tracker token; the new visit joins their group (REQ-62). */
    public record SelfCheckInRequest(String identifyRef, String language, List<String> declaredCategories, String groupToken) {
    }

    /** API-D10: 201 with the number when the fee is zero (or already paid), 202 with the iPayment page while pending. */
    @PostMapping("/device/kiosk/self-checkin")
    public ResponseEntity<PaymentViews.SelfCheckInResponse> selfCheckIn(@RequestBody SelfCheckInRequest req, Actor device) {
        UUID patientId;
        try {
            patientId = UUID.fromString(req.identifyRef());
        } catch (IllegalArgumentException | NullPointerException e) {
            throw ApiException.validation("identify_ref is invalid");
        }
        Set<String> declared = req.declaredCategories() == null ? Set.of() : new HashSet<>(req.declaredCategories());
        String location = numbering.locationOfDevice(device.id());
        if (location == null) {
            throw ApiException.conflict("SELF_PAYMENT_OFF", "This kiosk has no issuing location");
        }
        PaymentIntent intent = payments.start(patientId, location, req.language() == null ? "ms" : req.language(), declared, Visit.Channel.KIOSK, device,
                tokens.groupAnchor(req.groupToken()));
        PaymentViews.SelfCheckInResponse body = payments.view(intent);
        return ResponseEntity.status(body.ticket() != null ? HttpStatus.CREATED : HttpStatus.ACCEPTED).body(body);
    }

    /** API-D11: the kiosk polls while the patient pays on the phone. */
    @GetMapping("/device/kiosk/payments/{intentId}")
    public PaymentViews.SelfCheckInResponse poll(@PathVariable UUID intentId, Actor device) {
        PaymentIntent intent = payments.get(intentId);
        if (intent.isPending()) {
            intent = payments.settle(intent, device);
        }
        return payments.view(intent);
    }

    /** API-D12: the patient gives up at the kiosk. */
    @PostMapping("/device/kiosk/payments/{intentId}/cancel")
    public PaymentViews.SelfCheckInResponse cancel(@PathVariable UUID intentId, Actor device) {
        return payments.view(payments.cancel(intentId, device));
    }

    /** API-X01: iPayment's signed notification. Unauthenticated path; the HMAC is the credential. */
    @PostMapping("/payments/ipayment/callback")
    public Map<String, Object> callback(@RequestBody String body, @RequestHeader(value = "X-IPayment-Signature", required = false) String signature) {
        PaymentIntent intent = payments.onCallback(body, signature);
        return Map.of("received", true, "state", intent.getState().name());
    }

    /** API-P13: state of a payment, for the phone; never patient data. */
    @GetMapping("/public/payments/{intentId}")
    public PaymentViews.PaymentView publicView(@PathVariable UUID intentId) {
        return payments.paymentView(payments.get(intentId));
    }

    /** API-P13: where the hosted page sends the phone back; lands on the tracker once a number exists. */
    @GetMapping("/public/payments/{intentId}/return")
    public ResponseEntity<Void> back(@PathVariable UUID intentId) {
        String target = payments.returnTarget(intentId);
        return ResponseEntity.status(HttpStatus.FOUND).header(HttpHeaders.LOCATION, target).location(URI.create(target)).build();
    }
}
