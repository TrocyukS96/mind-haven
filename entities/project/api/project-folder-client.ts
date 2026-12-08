import type { ProjectFolder } from '@/entities/project/model/types';
import { PlannerApiError } from '@/entities/planner/api/planner-client';

async function parseResponse<T>(response: Response): Promise<T> {
  const payload = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) {
    throw new PlannerApiError(payload.error ?? 'Request failed', response.status);
  }
  return payload;
}

export async function listProjectFoldersRequest(): Promise<ProjectFolder[]> {
  const response = await fetch('/api/project-folders');
  const payload = await parseResponse<{ folders: ProjectFolder[] }>(response);
  return payload.folders;
}

export async function createProjectFolderRequest(title: string): Promise<ProjectFolder> {
  const response = await fetch('/api/project-folders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title }),
  });
  const payload = await parseResponse<{ folder: ProjectFolder }>(response);
  return payload.folder;
}

export async function updateProjectFolderRequest(id: string, title: string): Promise<ProjectFolder> {
  const response = await fetch(`/api/project-folders/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title }),
  });
  const payload = await parseResponse<{ folder: ProjectFolder }>(response);
  return payload.folder;
}

export async function deleteProjectFolderRequest(
  id: string
): Promise<{ folderId: string; detachedProjectIds: string[] }> {
  const response = await fetch(`/api/project-folders/${id}`, { method: 'DELETE' });
  return parseResponse<{ ok: true; folderId: string; detachedProjectIds: string[] }>(response);
}
