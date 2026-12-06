-- AlterTable
ALTER TABLE "Survey" ADD COLUMN "form" JSONB, ADD COLUMN "extraAnswers" JSONB;

-- CreateTable
CREATE TABLE "SurveyTemplate" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "content" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SurveyTemplate_pkey" PRIMARY KEY ("id")
);
