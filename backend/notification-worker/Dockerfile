# Build context: backend/
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /src
COPY pom.xml .
COPY qms-api/pom.xml qms-api/
COPY qms-client/pom.xml qms-client/
COPY qms-core/pom.xml qms-core/
COPY his-adapter/pom.xml his-adapter/
COPY notification-worker/pom.xml notification-worker/
RUN mvn -q -B -pl notification-worker -am dependency:go-offline || true
COPY qms-api qms-api
COPY notification-worker notification-worker
RUN mvn -q -B -pl notification-worker -am -DskipTests package

FROM eclipse-temurin:21-jre
ENV TZ=Asia/Kuala_Lumpur JAVA_OPTS=""
RUN useradd -r -u 10001 app
USER app
WORKDIR /app
COPY --from=build /src/notification-worker/target/notification-worker-*.jar app.jar
EXPOSE 8082
ENTRYPOINT ["sh", "-c", "java $JAVA_OPTS -jar /app/app.jar"]
