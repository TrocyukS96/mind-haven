import type { Project, ProjectFolder } from '@/entities/project/model/types';

export const FOLDER_TITLE_MAX = 100;
const FOLDER_ID = /^[A-Za-z0-9_-]{1,80}$/;
const REJECTED_FOLDER_IDS = new Set(['null', 'undefined', 'none']);

export type FolderTitleResult =
  | { ok: true; title: string; titleKey: string }
  | { ok: false; code: 'INVALID_INPUT' | 'FOLDER_TITLE_REQUIRED' | 'FOLDER_TITLE_TOO_LONG' };

export type FolderPatchResult =
  | { type: 'omit' }
  | { type: 'set'; folderId: string | null }
  | { type: 'invalid' };

export function folderTitleKey(title: string): string {
  return title.trim().toLowerCase();
}

export function readFolderTitle(value: unknown): FolderTitleResult {
  if (typeof value !== 'string') return { ok: false, code: 'INVALID_INPUT' };
  const title = value.trim();
  if (!title) return { ok: false, code: 'FOLDER_TITLE_REQUIRED' };
  if (title.length > FOLDER_TITLE_MAX) return { ok: false, code: 'FOLDER_TITLE_TOO_LONG' };
  return { ok: true, title, titleKey: title.toLowerCase() };
}

export function normalizeFolderId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || REJECTED_FOLDER_IDS.has(trimmed.toLowerCase())) return null;
  if (!FOLDER_ID.test(trimmed)) return null;
  return trimmed;
}

export function readFolderPatch(included: boolean, value: unknown): FolderPatchResult {
  if (!included) return { type: 'omit' };
  if (value === null) return { type: 'set', folderId: null };
  if (typeof value !== 'string') return { type: 'invalid' };
  const trimmed = value.trim();
  if (!trimmed || REJECTED_FOLDER_IDS.has(trimmed.toLowerCase())) return { type: 'invalid' };
  if (!FOLDER_ID.test(trimmed)) return { type: 'invalid' };
  return { type: 'set', folderId: trimmed };
}

export function readCreateFolderId(value: unknown): FolderPatchResult {
  if (value === undefined || value === null) return { type: 'set', folderId: null };
  return readFolderPatch(true, value);
}

export function normalizeStoredProject<T extends object>(project: T): Omit<T, 'folderId'> & { folderId: string | null } {
  return { ...project, folderId: normalizeFolderId((project as { folderId?: unknown }).folderId) };
}

export function bindProjectsToFolders<T extends { folderId?: unknown }>(
  projects: T[],
  folders: ProjectFolder[]
): Array<T & { folderId: string | null }> {
  const folderIds = new Set(folders.map((folder) => folder.id));
  return projects.map((project) => {
    const folderId = normalizeFolderId(project.folderId);
    return { ...project, folderId: folderId && folderIds.has(folderId) ? folderId : null };
  });
}

export function detachForeignProjectFolders<T extends { folderId?: unknown }>(input: {
  ownerId: string | null;
  userId: string;
  folders: ProjectFolder[];
  projects: T[];
}): {
  ownerId: string;
  folders: ProjectFolder[];
  projects: Array<Omit<T, 'folderId'> & { folderId: string | null }>;
  changed: boolean;
} {
  if (input.ownerId && input.ownerId !== input.userId) {
    return {
      ownerId: input.userId,
      folders: [],
      projects: input.projects.map((project) => ({ ...project, folderId: null })),
      changed: true,
    };
  }

  return {
    ownerId: input.userId,
    folders: input.folders,
    projects: input.projects.map((project) => normalizeStoredProject(project)),
    changed: input.ownerId !== input.userId,
  };
}

export function sameFolder(current: unknown, next: string | null): boolean {
  return normalizeFolderId(current) === next;
}

export function preserveChangedFolderMembership<T extends { id: string; folderId?: unknown }>(
  mergedProjects: T[],
  currentProjects: Array<{ id: string; folderId?: unknown }>,
  startedMembership: ReadonlyMap<string, string | null>
): T[] {
  const currentById = new Map(
    currentProjects.map((project) => [project.id, normalizeFolderId(project.folderId)])
  );

  return mergedProjects.map((project) => {
    if (!startedMembership.has(project.id)) return project;
    const current = currentById.get(project.id);
    if (current === undefined || current === startedMembership.get(project.id)) return project;
    return { ...project, folderId: current };
  });
}

export function isProjectFolder(value: unknown): value is ProjectFolder {
  if (!value || typeof value !== 'object') return false;
  const folder = value as Partial<ProjectFolder>;
  return (
    typeof folder.id === 'string' &&
    typeof folder.title === 'string' &&
    typeof folder.createdAt === 'string' &&
    typeof folder.updatedAt === 'string'
  );
}

export function normalizeStoredFolders(value: unknown): ProjectFolder[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isProjectFolder);
}

export type StoredProject = Project;
