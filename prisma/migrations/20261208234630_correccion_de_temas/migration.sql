-- AlterTable
ALTER TABLE "Analysis" ADD COLUMN     "correctedAt" TIMESTAMP(3),
ADD COLUMN     "correctedTopics" TEXT[] DEFAULT ARRAY[]::TEXT[];
