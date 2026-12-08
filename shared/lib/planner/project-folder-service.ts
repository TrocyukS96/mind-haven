import type { ProjectFolder } from '@/entities/project/model/types';
import { prisma } from '@/shared/lib/db';
import { isPrismaErrorCode, PlannerHttpError } from '@/shared/lib/planner/planner-error';
import { readFolderTitle } from '@/shared/lib/planner/project-folder-rules';

function mapFolder(row: {
  id: string;
  title: string;
  createdAt: Date;
  updatedAt: Date;
}): ProjectFolder {
  return {
    id: row.id,
    title: row.title,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function assertUniqueTitle(userId: string, titleKey: string, ignoreId?: string): Promise<void> {
  const existing = await prisma.projectFolder.findFirst({
    where: { userId, titleKey, ...(ignoreId ? { NOT: { id: ignoreId } } : {}) },
    select: { id: true },
  });
  if (existing) throw new PlannerHttpError('FOLDER_TITLE_TAKEN', 409);
}

export async function listProjectFolders(userId: string): Promise<ProjectFolder[]> {
  const rows = await prisma.projectFolder.findMany({
    where: { userId },
    orderBy: { title: 'asc' },
  });
  return rows.map(mapFolder);
}

export async function getProjectFolder(userId: string, folderId: string): Promise<ProjectFolder | null> {
  const row = await prisma.projectFolder.findFirst({ where: { id: folderId, userId } });
  return row ? mapFolder(row) : null;
}

export async function createProjectFolder(userId: string, input: { title?: unknown }): Promise<ProjectFolder> {
  const title = readFolderTitle(input.title);
  if (!title.ok) throw new PlannerHttpError(title.code, 400);
  await assertUniqueTitle(userId, title.titleKey);

  try {
    const row = await prisma.projectFolder.create({
      data: { userId, title: title.title, titleKey: title.titleKey },
    });
    return mapFolder(row);
  } catch (error) {
    if (isPrismaErrorCode(error, 'P2002')) throw new PlannerHttpError('FOLDER_TITLE_TAKEN', 409);
    throw error;
  }
}

export async function updateProjectFolder(
  userId: string,
  folderId: string,
  input: { title?: unknown }
): Promise<ProjectFolder> {
  const existing = await prisma.projectFolder.findFirst({ where: { id: folderId, userId }, select: { id: true } });
  if (!existing) throw new PlannerHttpError('FOLDER_NOT_FOUND', 404);

  const title = readFolderTitle(input.title);
  if (!title.ok) throw new PlannerHttpError(title.code, 400);
  await assertUniqueTitle(userId, title.titleKey, folderId);

  try {
    const row = await prisma.projectFolder.update({
      where: { id: folderId },
      data: { title: title.title, titleKey: title.titleKey },
    });
    return mapFolder(row);
  } catch (error) {
    if (isPrismaErrorCode(error, 'P2002')) throw new PlannerHttpError('FOLDER_TITLE_TAKEN', 409);
    throw error;
  }
}

export async function deleteProjectFolder(
  userId: string,
  folderId: string
): Promise<{ folderId: string; detachedProjectIds: string[] }> {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.projectFolder.findFirst({
      where: { id: folderId, userId },
      select: { id: true },
    });
    if (!existing) throw new PlannerHttpError('FOLDER_NOT_FOUND', 404);

    const owned = await tx.project.findMany({
      where: { userId, folderId },
      select: { id: true },
    });
    const detachedProjectIds = owned.map((project) => project.id);

    if (detachedProjectIds.length > 0) {
      await tx.project.updateMany({
        where: { userId, folderId, id: { in: detachedProjectIds } },
        data: { folderId: null },
      });
    }

    await tx.projectFolder.delete({ where: { id: folderId } });
    return { folderId, detachedProjectIds };
  });
}
