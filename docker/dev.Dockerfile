# Development image for `docker compose --profile app up`: Node + pnpm (via corepack),
# with the repository bind-mounted at /app.
FROM node:24-slim
RUN corepack enable
WORKDIR /app
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    NUXT_TELEMETRY_DISABLED=1
EXPOSE 3000
CMD ["sh", "-c", "pnpm install --frozen-lockfile && pnpm dev --host 0.0.0.0"]
