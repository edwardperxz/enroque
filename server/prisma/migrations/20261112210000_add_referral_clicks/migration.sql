-- CreateTable
CREATE TABLE "referral_clicks" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "referral_clicks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "referral_clicks_source_idx" ON "referral_clicks"("source");

-- CreateIndex
CREATE INDEX "referral_clicks_createdAt_idx" ON "referral_clicks"("createdAt");
