import { sameFolder } from '@/shared/lib/planner/project-folder-rules';

const PROJECT_DRAG_PREFIX = 'project-drag:';
const FOLDER_DROP_PREFIX = 'folder-drop:';

export function projectDragId(projectId: string): string {
  return `${PROJECT_DRAG_PREFIX}${projectId}`;
}

export function parseProjectDragId(id: string): string | null {
  return id.startsWith(PROJECT_DRAG_PREFIX) ? id.slice(PROJECT_DRAG_PREFIX.length) : null;
}

export function folderDropId(folderId: string): string {
  return `${FOLDER_DROP_PREFIX}${folderId}`;
}

export function looseDropId(): string {
  return `${FOLDER_DROP_PREFIX}loose`;
}

export function parseFolderDropId(
  id: string
): { kind: 'folder'; folderId: string } | { kind: 'loose' } | null {
  if (!id.startsWith(FOLDER_DROP_PREFIX)) return null;
  const raw = id.slice(FOLDER_DROP_PREFIX.length);
  if (raw === 'loose') return { kind: 'loose' };
  if (!raw) return null;
  return { kind: 'folder', folderId: raw };
}

function dragIdentifier(value: unknown): string | null {
  if (typeof value === 'string' && value) return value;
  if (typeof value === 'number') return String(value);
  return null;
}

export function resolveProjectDrop(input: {
  activeId: unknown;
  overId: unknown;
  currentFolderId: unknown;
}): { projectId: string; folderId: string | null } | null {
  const activeId = dragIdentifier(input.activeId);
  const projectId = activeId ? parseProjectDragId(activeId) : null;
  if (!projectId) return null;

  const overId = dragIdentifier(input.overId);
  if (!overId) return null;

  const target = parseFolderDropId(overId);
  if (!target) return null;

  const folderId = target.kind === 'loose' ? null : target.folderId;
  if (sameFolder(input.currentFolderId, folderId)) return null;
  return { projectId, folderId };
}
