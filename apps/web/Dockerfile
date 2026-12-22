# ============================================================================
# Ritesh AI Marketing — Web Dockerfile (Multi-stage production build)
# ============================================================================
FROM node:24-slim AS base

WORKDIR /app

# ============================================================================
# Dependencies stage
# ============================================================================
FROM base AS deps
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund

# ============================================================================
# Build stage
# ============================================================================
FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# ============================================================================
# Runner stage
# ============================================================================
FROM base AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

# Create non-root user
RUN groupadd -r nodeapp && useradd -r -g nodeapp nodeapp

# Copy standalone build output
COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/standalone ./standalone
COPY --from=builder /app/.next/static ./standalone/.next/static

USER nodeapp

EXPOSE 3000

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=10s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3000/', r => { if (r.statusCode !== 200) process.exit(1) })" || exit 1

CMD ["node", "standalone/server.js"]
