-- AlterTable
ALTER TABLE "users" ADD COLUMN     "allowFriendRequests" BOOLEAN NOT NULL DEFAULT true,
ALTER COLUMN "ratingPeak" SET DEFAULT 0;
