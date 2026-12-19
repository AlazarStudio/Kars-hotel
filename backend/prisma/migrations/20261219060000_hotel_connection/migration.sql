ALTER TABLE "tenant" ADD COLUMN "onboarding_key" TEXT, ADD COLUMN "onboarding_state" TEXT,
  ADD CONSTRAINT "tenant_onboarding_pair" CHECK (
    ("onboarding_key" IS NULL AND "onboarding_state" IS NULL) OR
    ("onboarding_key" IS NOT NULL AND "onboarding_state" IS NOT NULL AND "onboarding_state" IN ('WAITING', 'ACTIVE', 'SUSPENDED'))
  );
CREATE UNIQUE INDEX "tenant_onboarding_key_key" ON "tenant"("onboarding_key");
