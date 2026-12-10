package my.gov.moh.hqs.core.queue;

import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import my.gov.moh.hqs.core.admin.TicketSeries;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;

/** Atomic ticket numbering per facility, day and series (INV-3, docs/spec/02 §8.3). */
@Component
public class TicketAllocator {

    @PersistenceContext
    private EntityManager em;

    /** Next number of the series today, zero-padded to the series' digits; grows past the width instead of wrapping (EC-06). */
    @Transactional(propagation = Propagation.MANDATORY)
    public String allocate(String facility, LocalDate serviceDate, TicketSeries series) {
        Number n = (Number) em.createNativeQuery("""
                        INSERT INTO ticket_sequence (facility_code, service_date, series_code, last_no)
                        VALUES (:f, :d, :s, 1)
                        ON CONFLICT (facility_code, service_date, series_code)
                        DO UPDATE SET last_no = ticket_sequence.last_no + 1
                        RETURNING last_no
                        """)
                .setParameter("f", facility)
                .setParameter("d", serviceDate)
                .setParameter("s", series.code())
                .getSingleResult();
        return format(series.code(), series.getDigits(), n.intValue());
    }

    static String format(String code, int digits, int no) {
        return code + String.format("%0" + Math.max(1, digits) + "d", no);
    }
}
