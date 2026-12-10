# Build context: backend/ (docker compose --profile apps build, or CI package stage)
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /src
COPY pom.xml .
COPY qms-api/pom.xml qms-api/
COPY qms-client/pom.xml qms-client/
COPY qms-core/pom.xml qms-core/
COPY his-adapter/pom.xml his-adapter/
COPY notification-worker/pom.xml notification-worker/
RUN mvn -q -B -pl his-adapter -am dependency:go-offline || true
COPY qms-api qms-api
COPY his-adapter his-adapter
RUN mvn -q -B -pl his-adapter -am -DskipTests package

FROM eclipse-temurin:21-jre
ENV TZ=Asia/Kuala_Lumpur JAVA_OPTS=""
RUN useradd -r -u 10001 app
USER app
WORKDIR /app
COPY --from=build /src/his-adapter/target/his-adapter-*.jar app.jar
EXPOSE 8081
ENTRYPOINT ["sh", "-c", "java $JAVA_OPTS -jar /app/app.jar"]
