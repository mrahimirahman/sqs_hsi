package my.gov.moh.hqs.core.shared.web;

import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.net.URI;
import java.util.List;

/** Renders {@link ApiException} and validation failures as RFC 9457 problem details with a {@code code}. */
@RestControllerAdvice
public class ProblemHandler {

    private static final Logger log = LoggerFactory.getLogger(ProblemHandler.class);

    @ExceptionHandler(ApiException.class)
    public ProblemDetail apiException(ApiException ex, HttpServletRequest request) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(ex.getStatus(), ex.getMessage());
        problem.setTitle(ex.getStatus().getReasonPhrase());
        problem.setType(URI.create("https://qms.moh.gov.my/problems/" + ex.getCode().toLowerCase()));
        problem.setProperty("code", ex.getCode());
        problem.setInstance(URI.create(request.getRequestURI()));
        ex.getExtras().forEach(problem::setProperty);
        if (ex.getStatus().is5xxServerError()) {
            log.error("{} {}: {}", request.getMethod(), request.getRequestURI(), ex.getMessage(), ex);
        }
        return problem;
    }

    /** Two requests changed the same row at once (@Version), or a uniqueness rule fired: 409, retry with fresh data. */
    @ExceptionHandler({org.springframework.orm.ObjectOptimisticLockingFailureException.class,
            org.springframework.dao.DataIntegrityViolationException.class,
            org.springframework.dao.PessimisticLockingFailureException.class})
    public ProblemDetail conflict(RuntimeException ex, HttpServletRequest request) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, "The record was changed by another request; please retry");
        problem.setTitle("Conflict");
        problem.setProperty("code", "CONCURRENT_UPDATE");
        problem.setInstance(URI.create(request.getRequestURI()));
        log.warn("{} {}: {}", request.getMethod(), request.getRequestURI(), ex.getClass().getSimpleName());
        return problem;
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ProblemDetail invalid(MethodArgumentNotValidException ex, HttpServletRequest request) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, "Request body is invalid");
        problem.setTitle("Bad Request");
        problem.setProperty("code", "VALIDATION");
        problem.setInstance(URI.create(request.getRequestURI()));
        List<String> errors = ex.getBindingResult().getFieldErrors().stream()
                .map(e -> e.getField() + ": " + e.getDefaultMessage()).toList();
        problem.setProperty("errors", errors);
        return problem;
    }
}
