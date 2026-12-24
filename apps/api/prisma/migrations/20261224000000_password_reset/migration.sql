-- Self-service password reset: one active token per user, stored as a SHA-256
-- hash with an expiry. RLS on "User" is already enabled, so no policy changes
-- are needed for these additive columns.
ALTER TABLE "User"
    ADD COLUMN "passwordResetTokenHash" TEXT,
    ADD COLUMN "passwordResetExpiresAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "User_passwordResetTokenHash_key" ON "User"("passwordResetTokenHash");
