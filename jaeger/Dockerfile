# Jaeger 2.x + Caddy en un solo contenedor para Render (un único puerto público).
# El binario de Jaeger se copia de la imagen oficial; ruta verificada con
# `docker create` + `docker cp jaeger:/cmd/jaeger/jaeger-linux` (ver README).
FROM jaegertracing/jaeger:2.23.0 AS jaeger

FROM caddy:2.10.2-alpine
COPY --from=jaeger /cmd/jaeger/jaeger-linux /usr/local/bin/jaeger
COPY config.yaml /etc/jaeger/config.yaml
COPY Caddyfile /etc/caddy/Caddyfile
COPY arrancar.sh /usr/local/bin/arrancar.sh

# Render free: 512 MB. Límite blando para el recolector de Go + tope de trazas en memoria.
ENV GOMEMLIMIT=380MiB \
    JAEGER_MAX_TRACES=10000 \
    PORT=10000

# La imagen oficial de Caddy trae la file capability cap_net_bind_service=ep en /usr/bin/caddy
# (para abrir :80/:443 sin root). Si el entorno no concede esa capability (Render, o
# docker run --cap-drop ALL), execve falla: "caddy: Operation not permitted", salida 126.
# Caddy escucha en $PORT=10000 (>1024), así que no la necesita: se quita y se comprueba.
RUN apk add --no-cache libcap \
    && setcap -r /usr/bin/caddy \
    && test -z "$(getcap /usr/bin/caddy)" \
    && apk del libcap \
    && chmod 0755 /usr/local/bin/arrancar.sh /usr/local/bin/jaeger \
    && addgroup -S jaeger && adduser -S -G jaeger jaeger \
    && mkdir -p /data/caddy /config/caddy && chown -R jaeger:jaeger /data /config
USER jaeger
ENV XDG_DATA_HOME=/data XDG_CONFIG_HOME=/config

EXPOSE 10000
ENTRYPOINT ["/usr/local/bin/arrancar.sh"]
