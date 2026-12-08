import type { Project } from '@/entities/project/model/types';

export interface FolderStats {
  count: number;
  progress: number;
  archivedOnly: boolean;
}

export function calculateFolderStats(projects: Project[]): FolderStats {
  const count = projects.length;
  const included = projects.filter((project) => project.status !== 'archived');
  if (included.length === 0) {
    return { count, progress: 0, archivedOnly: count > 0 };
  }

  const total = included.reduce((sum, project) => sum + project.progress, 0);
  return {
    count,
    progress: Math.round(total / included.length),
    archivedOnly: false,
  };
}
