package my.gov.moh.hqs.core.payment;

import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public final class PaymentRepositories {

    private PaymentRepositories() {
    }

    public interface Intents extends JpaRepository<PaymentIntent, UUID> {
        Optional<PaymentIntent> findByGatewayRef(String gatewayRef);
        Optional<PaymentIntent> findFirstByPatientIdAndServiceDateAndStateInOrderByCreatedAtDesc(UUID patientId, LocalDate serviceDate,
                                                                                                 Collection<PaymentIntent.State> states);
        List<PaymentIntent> findByStateIn(Collection<PaymentIntent.State> states);
    }
}
