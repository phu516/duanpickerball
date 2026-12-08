FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /app
COPY pom.xml ./
RUN mvn -B dependency:go-offline
COPY src ./src
RUN mvn -B package -DskipTests

FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /app/target/pickleball-api-0.2.0.jar app.jar
EXPOSE 8080
# Leave room for metaspace, thread stacks, direct buffers and the JVM itself on a 512 MB instance.
ENV JAVA_TOOL_OPTIONS="-Xms64m -Xmx256m -XX:MaxDirectMemorySize=32m -XX:ReservedCodeCacheSize=48m -Xss512k -XX:ActiveProcessorCount=2" \
    SERVER_TOMCAT_THREADS_MAX=32 \
    SERVER_TOMCAT_THREADS_MIN_SPARE=2 \
    SPRING_DATASOURCE_HIKARI_MAXIMUM_POOL_SIZE=4 \
    SPRING_DATASOURCE_HIKARI_MINIMUM_IDLE=1
ENTRYPOINT ["java", "-XX:+UseContainerSupport", "-XX:+UseG1GC", "-Djava.security.egd=file:/dev/./urandom", "-jar", "app.jar"]
