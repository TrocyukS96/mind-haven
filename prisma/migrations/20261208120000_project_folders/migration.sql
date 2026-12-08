-- Project folders. Existing projects keep their ids and receive folderId = NULL.
-- Folder deletion must not delete projects: Project.folderId uses ON DELETE SET NULL.
--
-- Rollback:
-- ALTER TABLE "Project" DROP CONSTRAINT IF EXISTS "Project_folderId_fkey";
-- DROP INDEX IF EXISTS "Project_userId_folderId_idx";
-- ALTER TABLE "Project" DROP COLUMN IF EXISTS "folderId";
-- ALTER TABLE "ProjectFolder" DROP CONSTRAINT IF EXISTS "ProjectFolder_userId_fkey";
-- DROP TABLE IF EXISTS "ProjectFolder";

CREATE TABLE "ProjectFolder" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "titleKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectFolder_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "Project" ADD COLUMN "folderId" TEXT;

CREATE INDEX "ProjectFolder_userId_idx" ON "ProjectFolder"("userId");

CREATE UNIQUE INDEX "ProjectFolder_userId_titleKey_key" ON "ProjectFolder"("userId", "titleKey");

CREATE INDEX "Project_userId_folderId_idx" ON "Project"("userId", "folderId");

ALTER TABLE "ProjectFolder"
ADD CONSTRAINT "ProjectFolder_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Project"
ADD CONSTRAINT "Project_folderId_fkey"
FOREIGN KEY ("folderId") REFERENCES "ProjectFolder"("id") ON DELETE SET NULL ON UPDATE CASCADE;
