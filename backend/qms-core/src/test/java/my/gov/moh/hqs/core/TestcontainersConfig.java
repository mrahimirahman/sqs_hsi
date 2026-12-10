package my.gov.moh.hqs.core;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.springframework.test.context.DynamicPropertyRegistrar;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.containers.RabbitMQContainer;
import org.testcontainers.utility.DockerImageName;

import java.time.Duration;

/**
 * Shared containers for integration tests (plan/01 §5). PostgreSQL uses a service connection; RabbitMQ's
 * connection details are registered explicitly because Boot 4 keeps that factory in a separate module.
 * Redis is a projection and is not needed by the skeleton's tests.
 */
@TestConfiguration(proxyBeanMethods = false)
public class TestcontainersConfig {

    /** Docker Desktop on a shared developer machine can take well over the 60 s default to start a cold image. */
    private static final Duration STARTUP = Duration.ofMinutes(4);

    @Bean
    @ServiceConnection
    PostgreSQLContainer postgres() {
        // not chained: ecj (the IDE) erases the raw SELF differently from javac and refuses the fluent form
        PostgreSQLContainer c = new PostgreSQLContainer(DockerImageName.parse("postgres:16-alpine"));
        c.withStartupTimeout(STARTUP);
        return c;
    }

    @Bean
    RabbitMQContainer rabbit() {
        RabbitMQContainer c = new RabbitMQContainer(DockerImageName.parse("rabbitmq:4-management-alpine"));
        c.withStartupTimeout(STARTUP);
        return c;
    }

    @Bean
    DynamicPropertyRegistrar rabbitProperties(RabbitMQContainer rabbit) {
        return registry -> {
            registry.add("spring.rabbitmq.host", rabbit::getHost);
            registry.add("spring.rabbitmq.port", rabbit::getAmqpPort);
            registry.add("spring.rabbitmq.username", rabbit::getAdminUsername);
            registry.add("spring.rabbitmq.password", rabbit::getAdminPassword);
        };
    }
}
