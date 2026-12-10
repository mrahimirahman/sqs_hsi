package my.gov.moh.hqs.core;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.modulith.Modulithic;
import org.springframework.scheduling.annotation.EnableScheduling;

/**
 * QMS core: a Spring Modulith (ADR-0001). Each direct sub-package is an application module:
 * {@code visit}, {@code journey}, {@code queue}, {@code display}, {@code analytics}, {@code admin},
 * {@code integration}, {@code api}; {@code shared} and {@code security} are open modules used by all.
 * Repositories are nested in per-module holder classes, hence {@code considerNestedRepositories}.
 */
@SpringBootApplication
@Modulithic(systemName = "QMS", sharedModules = {"shared", "security"})
@ConfigurationPropertiesScan
@EnableJpaRepositories(basePackageClasses = QmsCoreApplication.class, considerNestedRepositories = true)
@EnableScheduling
public class QmsCoreApplication {

    public static void main(String[] args) {
        SpringApplication.run(QmsCoreApplication.class, args);
    }
}
