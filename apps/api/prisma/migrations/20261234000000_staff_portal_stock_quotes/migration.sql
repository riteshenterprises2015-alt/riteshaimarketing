-- Additive-only: outstanding bill fields + soft delete, outlet colour, staff
-- portal login/permissions, task master default staff, rich order item fields
-- (free qty, discount, GST) and physical stock count sessions.

-- Outlet deals: outstanding bill details + soft delete for deleted records view.
ALTER TABLE "outlet_deals" ADD COLUMN IF NOT EXISTS "billNo" TEXT;
ALTER TABLE "outlet_deals" ADD COLUMN IF NOT EXISTS "billDate" TIMESTAMP(3);
ALTER TABLE "outlet_deals" ADD COLUMN IF NOT EXISTS "remark" TEXT;
ALTER TABLE "outlet_deals" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "outlet_deals_ownerId_type_deletedAt_idx" ON "outlet_deals"("ownerId", "type", "deletedAt");

-- Outlet party colour (used by Highlight Point deals).
ALTER TABLE "outlets" ADD COLUMN IF NOT EXISTS "color" TEXT;

-- Staff portal login + per-menu permissions.
ALTER TABLE "staff" ADD COLUMN IF NOT EXISTS "loginId" TEXT;
ALTER TABLE "staff" ADD COLUMN IF NOT EXISTS "passwordHash" TEXT;
ALTER TABLE "staff" ADD COLUMN IF NOT EXISTS "permissions" JSONB;
ALTER TABLE "staff" ADD COLUMN IF NOT EXISTS "lastLoginAt" TIMESTAMP(3);
CREATE UNIQUE INDEX IF NOT EXISTS "staff_loginId_key" ON "staff"("loginId");

-- Task Master default staff (auto-assigned when the task type is picked).
ALTER TABLE "task_masters" ADD COLUMN IF NOT EXISTS "defaultStaffId" UUID;
CREATE INDEX IF NOT EXISTS "task_masters_ownerId_defaultStaffId_idx" ON "task_masters"("ownerId", "defaultStaffId");

-- Order items: free quantity, discount, GST and item metadata.
ALTER TABLE "order_items" ADD COLUMN IF NOT EXISTS "freeQty" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "order_items" ADD COLUMN IF NOT EXISTS "discountPercent" DOUBLE PRECISION;
ALTER TABLE "order_items" ADD COLUMN IF NOT EXISTS "gstRate" DOUBLE PRECISION;
ALTER TABLE "order_items" ADD COLUMN IF NOT EXISTS "hsn" TEXT;
ALTER TABLE "order_items" ADD COLUMN IF NOT EXISTS "itemCode" TEXT;
ALTER TABLE "order_items" ADD COLUMN IF NOT EXISTS "taxableValue" DOUBLE PRECISION;
ALTER TABLE "order_items" ADD COLUMN IF NOT EXISTS "gstAmount" DOUBLE PRECISION;
ALTER TABLE "order_items" ADD COLUMN IF NOT EXISTS "batchNo" TEXT;
ALTER TABLE "order_items" ADD COLUMN IF NOT EXISTS "expiryDate" TIMESTAMP(3);

-- Physical stock count sessions + per-item rows.
CREATE TABLE IF NOT EXISTS "stock_counts" (
  "id" UUID NOT NULL,
  "ownerId" UUID NOT NULL,
  "countDate" TIMESTAMP(3) NOT NULL,
  "title" TEXT,
  "notes" TEXT,
  "options" JSONB,
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "createdByStaffId" UUID,
  "approvedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "stock_counts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "stock_count_items" (
  "id" UUID NOT NULL,
  "stockCountId" UUID NOT NULL,
  "itemIndex" INTEGER,
  "itemCode" TEXT,
  "barcode" TEXT,
  "name" TEXT NOT NULL,
  "company" TEXT,
  "category" TEXT,
  "groupName" TEXT,
  "rackNo" TEXT,
  "unit1" TEXT,
  "unit2" TEXT,
  "mrp" DOUBLE PRECISION,
  "rate" DOUBLE PRECISION,
  "gstRate" DOUBLE PRECISION,
  "hsn" TEXT,
  "batchNo" TEXT,
  "expiryDate" TIMESTAMP(3),
  "computerStock" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "physicalStock" DOUBLE PRECISION,
  "difference" DOUBLE PRECISION,
  "approvalStatus" TEXT NOT NULL DEFAULT 'PENDING',
  "approvedAt" TIMESTAMP(3),
  "approvedByUserId" UUID,
  "approvedByStaffId" UUID,
  "updatedByStaffId" UUID,
  "updatedByUserId" UUID,
  "remark" TEXT,
  "source" TEXT NOT NULL DEFAULT 'IMPORT',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "stock_count_items_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "stock_counts_ownerId_countDate_idx" ON "stock_counts"("ownerId", "countDate");
CREATE INDEX IF NOT EXISTS "stock_count_items_stockCountId_idx" ON "stock_count_items"("stockCountId");
CREATE INDEX IF NOT EXISTS "stock_count_items_itemCode_idx" ON "stock_count_items"("itemCode");
CREATE INDEX IF NOT EXISTS "stock_count_items_barcode_idx" ON "stock_count_items"("barcode");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'task_masters_defaultStaffId_fkey') THEN
    ALTER TABLE "task_masters"
      ADD CONSTRAINT "task_masters_defaultStaffId_fkey"
      FOREIGN KEY ("defaultStaffId") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_counts_ownerId_fkey') THEN
    ALTER TABLE "stock_counts"
      ADD CONSTRAINT "stock_counts_ownerId_fkey"
      FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_counts_createdByStaffId_fkey') THEN
    ALTER TABLE "stock_counts"
      ADD CONSTRAINT "stock_counts_createdByStaffId_fkey"
      FOREIGN KEY ("createdByStaffId") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_count_items_stockCountId_fkey') THEN
    ALTER TABLE "stock_count_items"
      ADD CONSTRAINT "stock_count_items_stockCountId_fkey"
      FOREIGN KEY ("stockCountId") REFERENCES "stock_counts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_count_items_updatedByStaffId_fkey') THEN
    ALTER TABLE "stock_count_items"
      ADD CONSTRAINT "stock_count_items_updatedByStaffId_fkey"
      FOREIGN KEY ("updatedByStaffId") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_count_items_approvedByStaffId_fkey') THEN
    ALTER TABLE "stock_count_items"
      ADD CONSTRAINT "stock_count_items_approvedByStaffId_fkey"
      FOREIGN KEY ("approvedByStaffId") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

ALTER TABLE "stock_counts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "stock_count_items" ENABLE ROW LEVEL SECURITY;
