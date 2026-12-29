-- Additive-only: catalog orders (per-user) + order items. No existing table is
-- altered or dropped; activity/login logs reuse the existing AuditLog table.

CREATE TABLE IF NOT EXISTS "orders" (
  "id" UUID NOT NULL,
  "orderNo" TEXT NOT NULL,
  "ownerId" UUID NOT NULL,
  "profileId" UUID,
  "profileSlug" TEXT,
  "customerName" TEXT NOT NULL,
  "customerPhone" TEXT NOT NULL,
  "customerEmail" TEXT,
  "customerAddress" TEXT,
  "note" TEXT,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "orderDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "statusDate" TIMESTAMP(3),
  "remark" TEXT,
  "subtotal" DOUBLE PRECISION,
  "totalItems" INTEGER NOT NULL DEFAULT 0,
  "totalQuantity" INTEGER NOT NULL DEFAULT 0,
  "statusHistory" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "orders_orderNo_key" ON "orders"("orderNo");
CREATE INDEX IF NOT EXISTS "orders_ownerId_createdAt_idx" ON "orders"("ownerId", "createdAt");
CREATE INDEX IF NOT EXISTS "orders_ownerId_status_idx" ON "orders"("ownerId", "status");

CREATE TABLE IF NOT EXISTS "order_items" (
  "id" UUID NOT NULL,
  "orderId" UUID NOT NULL,
  "productIndex" INTEGER NOT NULL,
  "name" TEXT NOT NULL,
  "company" TEXT,
  "category" TEXT,
  "details" TEXT,
  "priceLabel" TEXT,
  "mrpLabel" TEXT,
  "unitPrice" DOUBLE PRECISION,
  "quantity" INTEGER NOT NULL,
  "lineTotal" DOUBLE PRECISION,
  "photoUrl" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "order_items_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "order_items_orderId_idx" ON "order_items"("orderId");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orders_ownerId_fkey') THEN
    ALTER TABLE "orders"
      ADD CONSTRAINT "orders_ownerId_fkey"
      FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'order_items_orderId_fkey') THEN
    ALTER TABLE "order_items"
      ADD CONSTRAINT "order_items_orderId_fkey"
      FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
