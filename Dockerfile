# Hosted Vikon Studio (Next.js standalone)
# Build: docker build -t vikon-studio .
# Run:   docker run -p 3000:3000 -e LUMA_AGENTS_API_KEY=... vikon-studio

FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build:standalone

FROM node:22-bookworm-slim AS run
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV HOSTNAME=0.0.0.0
ENV PORT=3000

# The standalone bundle contains the traced server and node_modules.
COPY --from=build /app/.next/standalone ./
# Static assets and public files are copied by prepare-standalone.mjs.
COPY --from=build /app/.next/standalone/.next/static ./.next/static
COPY --from=build /app/.next/standalone/public ./public

# Render history / saved settings (mount a volume here to persist).
RUN mkdir -p /data && chown node:node /data
ENV VIKON_CONFIG_DIR=/data
VOLUME ["/data"]

EXPOSE 3000
USER node
CMD ["node", "server.js"]
