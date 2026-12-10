# HQS frontend: builds the five Angular apps and serves them with nginx.
#
#   docker build -t hqs-frontend .
#   docker run -p 8081:80 -e QMS_API_UPSTREAM=http://host.docker.internal:8080 hqs-frontend
#
# Routes: /patient/ /kiosk/ /tv/ /door/ /staff/ ; /t/<token> -> patient app ; /api/ -> QMS_API_UPSTREAM ; /healthz

# ---------- build ----------
FROM node:24-alpine AS build
WORKDIR /workspace

ENV NX_DAEMON=false \
    NX_SKIP_NX_CACHE=true \
    CI=true

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .
RUN npx nx run-many -t build --configuration=production --projects=patient,kiosk,tv-display,door-display,staff-web

# ---------- serve ----------
FROM nginx:1.27-alpine AS serve

# Rendered by the nginx image's envsubst entrypoint into /etc/nginx/conf.d/default.conf
ENV QMS_API_UPSTREAM=http://qms-core:8080
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template

RUN rm -rf /usr/share/nginx/html/*
COPY --from=build /workspace/dist/apps/patient/browser     /usr/share/nginx/html/patient
COPY --from=build /workspace/dist/apps/kiosk/browser       /usr/share/nginx/html/kiosk
COPY --from=build /workspace/dist/apps/tv-display/browser  /usr/share/nginx/html/tv
COPY --from=build /workspace/dist/apps/door-display/browser /usr/share/nginx/html/door
COPY --from=build /workspace/dist/apps/staff-web/browser   /usr/share/nginx/html/staff

EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1/healthz || exit 1
