-- AlterTable
ALTER TABLE "users" ADD COLUMN "lastLoginAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "notifications" ADD COLUMN "broadcastId" TEXT;

-- CreateIndex
CREATE INDEX "notifications_broadcastId_idx" ON "notifications"("broadcastId");

-- CreateTable
CREATE TABLE "referral_links" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "destination" TEXT NOT NULL DEFAULT '/',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "referral_links_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "referral_links_slug_key" ON "referral_links"("slug");

-- CreateTable
CREATE TABLE "admin_users" (
    "id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "mustChangePassword" BOOLEAN NOT NULL DEFAULT true,
    "failedAttempts" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "lastLoginAt" TIMESTAMP(3),
    "passwordChangedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_users_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "admin_users_username_key" ON "admin_users"("username");

-- CreateTable
CREATE TABLE "admin_sessions" (
    "id" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "ip" TEXT,
    "userAgent" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "admin_sessions_tokenHash_key" ON "admin_sessions"("tokenHash");

-- CreateIndex
CREATE INDEX "admin_sessions_adminId_idx" ON "admin_sessions"("adminId");

-- CreateIndex
CREATE INDEX "admin_sessions_expiresAt_idx" ON "admin_sessions"("expiresAt");

-- AddForeignKey
ALTER TABLE "admin_sessions" ADD CONSTRAINT "admin_sessions_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "admin_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "admin_audit_logs" (
    "id" TEXT NOT NULL,
    "adminId" TEXT,
    "action" TEXT NOT NULL,
    "target" TEXT,
    "details" TEXT,
    "ip" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "admin_audit_logs_createdAt_idx" ON "admin_audit_logs"("createdAt");

-- CreateIndex
CREATE INDEX "admin_audit_logs_action_idx" ON "admin_audit_logs"("action");

-- CreateTable
CREATE TABLE "admin_broadcasts" (
    "id" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "link" TEXT,
    "audience" TEXT NOT NULL,
    "recipientCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_broadcasts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "admin_broadcasts_createdAt_idx" ON "admin_broadcasts"("createdAt");

-- Enlaces de redes iniciales (los que ya contaba /go/:red)
INSERT INTO "referral_links" ("id", "slug", "label", "destination", "enabled", "updatedAt") VALUES
    ('rl_instagram', 'instagram', 'Instagram', '/', true, CURRENT_TIMESTAMP),
    ('rl_tiktok', 'tiktok', 'TikTok', '/', true, CURRENT_TIMESTAMP),
    ('rl_x', 'x', 'X', '/', true, CURRENT_TIMESTAMP),
    ('rl_twitter', 'twitter', 'Twitter', '/', true, CURRENT_TIMESTAMP),
    ('rl_facebook', 'facebook', 'Facebook', '/', true, CURRENT_TIMESTAMP),
    ('rl_youtube', 'youtube', 'YouTube', '/', true, CURRENT_TIMESTAMP),
    ('rl_twitch', 'twitch', 'Twitch', '/', true, CURRENT_TIMESTAMP),
    ('rl_discord', 'discord', 'Discord', '/', true, CURRENT_TIMESTAMP),
    ('rl_reddit', 'reddit', 'Reddit', '/', true, CURRENT_TIMESTAMP),
    ('rl_threads', 'threads', 'Threads', '/', true, CURRENT_TIMESTAMP),
    ('rl_bluesky', 'bluesky', 'Bluesky', '/', true, CURRENT_TIMESTAMP),
    ('rl_linkedin', 'linkedin', 'LinkedIn', '/', true, CURRENT_TIMESTAMP),
    ('rl_whatsapp', 'whatsapp', 'WhatsApp', '/', true, CURRENT_TIMESTAMP),
    ('rl_telegram', 'telegram', 'Telegram', '/', true, CURRENT_TIMESTAMP);

-- Administrador inicial. Contraseña aleatoria guardada con scrypt; el panel obliga
-- a cambiarla en el primer inicio de sesión.
INSERT INTO "admin_users" ("id", "username", "passwordHash", "mustChangePassword") VALUES
    ('adm_owner', 'edward', 'scrypt$32768$8$1$0RNkxaJsfAJz3idoVIFlVQ==$O3aE2BS7eAHOxGFlCFik7P9W7jeRaG2NHqeH47ue0iRaVuh6LXme4d09DTL72sdfL7DEMyGFUWaGjZgMMtyXOg==', true);
