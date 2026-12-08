const STORAGE_PREFIX = 'mindhaven-project-folders-open:';

export function expandedFoldersKey(userId: string): string {
  return `${STORAGE_PREFIX}${userId || 'guest'}`;
}

export function readExpandedFolderIds(storage: Pick<Storage, 'getItem'>, userId: string): string[] {
  try {
    const raw = storage.getItem(expandedFoldersKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function writeExpandedFolderIds(storage: Pick<Storage, 'setItem'>, userId: string, ids: string[]): void {
  storage.setItem(expandedFoldersKey(userId), JSON.stringify([...new Set(ids)]));
}
