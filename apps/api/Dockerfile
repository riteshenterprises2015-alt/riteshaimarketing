# ============================================================================
# Ritesh AI Marketing — API Dockerfile (Multi-stage production build)
# ============================================================================
FROM node:24-slim AS base

WORKDIR /app
RUN apt-get update && apt-get install -y openssl && rm -rf /var/lib/apt/lists/*

# Create non-root user
RUN groupadd -r nodeapp && useradd -r -g nodeapp nodeapp

# ============================================================================
# Dependencies stage
# ============================================================================
FROM base AS deps
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund

# ============================================================================
# Prisma stage
# ============================================================================
FROM deps AS prisma
COPY prisma ./prisma/
RUN npx prisma generate

# ============================================================================
# Runner stage
# ============================================================================
FROM base AS runner
WORKDIR /app

# Copy production dependencies
COPY --from=deps /app/node_modules ./node_modules
COPY --from=prisma /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=prisma /app/node_modules/@prisma ./node_modules/@prisma

# Copy application source
COPY tsconfig.json ./
COPY src ./src/

# Set production environment
ENV NODE_ENV=production
ENV NODE_OPTIONS="--max-old-space-size=512"

# Run as non-root
USER nodeapp

EXPOSE 4000

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=10s --retries=3 \
  CMD node -e "require('http').get('http://localhost:4000/health', r => { if (r.statusCode !== 200) process.exit(1) })" || exit 1

CMD ["node", "dist/app.js"]
