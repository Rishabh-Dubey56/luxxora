-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "cancelRequestAnswer" TEXT,
ADD COLUMN     "cancelRequestReason" TEXT,
ADD COLUMN     "cancelRequestedAt" TIMESTAMP(3);
