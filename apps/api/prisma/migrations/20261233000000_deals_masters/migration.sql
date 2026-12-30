-- Additive-only: Field Sales Master (staff, outlets, task master, complaint
-- master) and Deal (outlet_deals) tables. No existing table or column is
-- altered or dropped. Every row is isolated per user through ownerId.

CREATE TABLE IF NOT EXISTS "staff" (
  "id" UUID NOT NULL,
  "ownerId" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "phone" TEXT,
  "email" TEXT,
  "designation" TEXT,
  "employeeCode" TEXT,
  "area" TEXT,
  "route" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "staff_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "staff_ownerId_name_idx" ON "staff"("ownerId", "name");
CREATE INDEX IF NOT EXISTS "staff_ownerId_isActive_idx" ON "staff"("ownerId", "isActive");

CREATE TABLE IF NOT EXISTS "outlets" (
  "id" UUID NOT NULL,
  "ownerId" UUID NOT NULL,
  "outletCode" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "contactPerson" TEXT,
  "phone" TEXT,
  "email" TEXT,
  "address" TEXT,
  "area" TEXT,
  "route" TEXT,
  "city" TEXT,
  "state" TEXT,
  "pincode" TEXT,
  "category" TEXT,
  "gstin" TEXT,
  "latitude" DOUBLE PRECISION,
  "longitude" DOUBLE PRECISION,
  "creditLimit" DOUBLE PRECISION,
  "notes" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "source" TEXT NOT NULL DEFAULT 'MANUAL',
  "salesmanId" UUID,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "outlets_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "outlets_ownerId_outletCode_key" ON "outlets"("ownerId", "outletCode");
CREATE INDEX IF NOT EXISTS "outlets_ownerId_name_idx" ON "outlets"("ownerId", "name");
CREATE INDEX IF NOT EXISTS "outlets_ownerId_area_idx" ON "outlets"("ownerId", "area");
CREATE INDEX IF NOT EXISTS "outlets_ownerId_route_idx" ON "outlets"("ownerId", "route");
CREATE INDEX IF NOT EXISTS "outlets_ownerId_salesmanId_idx" ON "outlets"("ownerId", "salesmanId");
CREATE INDEX IF NOT EXISTS "outlets_ownerId_createdAt_idx" ON "outlets"("ownerId", "createdAt");

CREATE TABLE IF NOT EXISTS "task_masters" (
  "id" UUID NOT NULL,
  "ownerId" UUID NOT NULL,
  "title" TEXT NOT NULL,
  "category" TEXT,
  "defaultPriority" TEXT NOT NULL DEFAULT 'MEDIUM',
  "description" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "task_masters_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "task_masters_ownerId_title_idx" ON "task_masters"("ownerId", "title");

CREATE TABLE IF NOT EXISTS "complaint_masters" (
  "id" UUID NOT NULL,
  "ownerId" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "defaultPriority" TEXT NOT NULL DEFAULT 'MEDIUM',
  "description" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "complaint_masters_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "complaint_masters_ownerId_name_idx" ON "complaint_masters"("ownerId", "name");

CREATE TABLE IF NOT EXISTS "outlet_deals" (
  "id" UUID NOT NULL,
  "ownerId" UUID NOT NULL,
  "outletId" UUID NOT NULL,
  "type" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "priority" TEXT,
  "amount" DOUBLE PRECISION,
  "paidAmount" DOUBLE PRECISION,
  "quantity" INTEGER,
  "productName" TEXT,
  "batchNo" TEXT,
  "dueDate" TIMESTAMP(3),
  "expiryDate" TIMESTAMP(3),
  "orderId" UUID,
  "assignedToId" UUID,
  "createdBy" UUID,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "outlet_deals_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "outlet_deals_orderId_key" ON "outlet_deals"("orderId");
CREATE INDEX IF NOT EXISTS "outlet_deals_ownerId_type_status_idx" ON "outlet_deals"("ownerId", "type", "status");
CREATE INDEX IF NOT EXISTS "outlet_deals_outletId_type_idx" ON "outlet_deals"("outletId", "type");
CREATE INDEX IF NOT EXISTS "outlet_deals_ownerId_outletId_idx" ON "outlet_deals"("ownerId", "outletId");
CREATE INDEX IF NOT EXISTS "outlet_deals_ownerId_dueDate_idx" ON "outlet_deals"("ownerId", "dueDate");
CREATE INDEX IF NOT EXISTS "outlet_deals_ownerId_createdAt_idx" ON "outlet_deals"("ownerId", "createdAt");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'staff_ownerId_fkey') THEN
    ALTER TABLE "staff"
      ADD CONSTRAINT "staff_ownerId_fkey"
      FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'outlets_ownerId_fkey') THEN
    ALTER TABLE "outlets"
      ADD CONSTRAINT "outlets_ownerId_fkey"
      FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'outlets_salesmanId_fkey') THEN
    ALTER TABLE "outlets"
      ADD CONSTRAINT "outlets_salesmanId_fkey"
      FOREIGN KEY ("salesmanId") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'task_masters_ownerId_fkey') THEN
    ALTER TABLE "task_masters"
      ADD CONSTRAINT "task_masters_ownerId_fkey"
      FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'complaint_masters_ownerId_fkey') THEN
    ALTER TABLE "complaint_masters"
      ADD CONSTRAINT "complaint_masters_ownerId_fkey"
      FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'outlet_deals_ownerId_fkey') THEN
    ALTER TABLE "outlet_deals"
      ADD CONSTRAINT "outlet_deals_ownerId_fkey"
      FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'outlet_deals_outletId_fkey') THEN
    ALTER TABLE "outlet_deals"
      ADD CONSTRAINT "outlet_deals_outletId_fkey"
      FOREIGN KEY ("outletId") REFERENCES "outlets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'outlet_deals_assignedToId_fkey') THEN
    ALTER TABLE "outlet_deals"
      ADD CONSTRAINT "outlet_deals_assignedToId_fkey"
      FOREIGN KEY ("assignedToId") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'outlet_deals_orderId_fkey') THEN
    ALTER TABLE "outlet_deals"
      ADD CONSTRAINT "outlet_deals_orderId_fkey"
      FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- Match existing tables: RLS on, no public policies (Prisma owner role bypasses).
ALTER TABLE "staff" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "outlets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "task_masters" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "complaint_masters" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "outlet_deals" ENABLE ROW LEVEL SECURITY;
