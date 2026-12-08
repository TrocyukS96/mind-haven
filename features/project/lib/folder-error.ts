import { PlannerApiError } from '@/entities/planner/api/planner-client';

type Translate = (key: string) => string;

export function folderErrorMessage(error: unknown, t: Translate): string {
  const message = error instanceof Error ? error.message : '';
  const status = error instanceof PlannerApiError ? error.status : 0;
  if (message === 'FOLDER_TITLE_TAKEN' || status === 409) return t('folders.duplicateTitle');
  if (message === 'FOLDER_TITLE_REQUIRED') return t('folders.titleRequired');
  if (message === 'FOLDER_TITLE_TOO_LONG') return t('folders.titleTooLong');
  if (message === 'FOLDER_NOT_FOUND' || message === 'PROJECT_NOT_FOUND' || status === 404) {
    return t('folders.notFound');
  }
  if (message === 'INVALID_FOLDER') return t('folders.invalidFolder');
  return t('folders.saveError');
}
