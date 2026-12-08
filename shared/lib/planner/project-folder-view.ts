import type { Project, ProjectFolder, ProjectStatus } from '@/entities/project/model/types';
import { calculateFolderStats, type FolderStats } from '@/shared/lib/planner/project-folder-stats';
import { normalizeFolderId } from '@/shared/lib/planner/project-folder-rules';

export interface FolderProjectGroup {
  folder: ProjectFolder;
  projects: Project[];
  totalCount: number;
  stats: FolderStats;
}

export interface ProjectFolderView {
  folders: FolderProjectGroup[];
  looseProjects: Project[];
  looseTotalCount: number;
  flat: boolean;
}

function byUpdatedDesc(left: Project, right: Project): number {
  return new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime();
}

function matchesStatus(project: Project, status: ProjectStatus | 'all'): boolean {
  return status === 'all' || project.status === status;
}

function matchesProjectQuery(project: Project, query: string): boolean {
  if (!query) return true;
  return project.title.toLowerCase().includes(query) || project.description.toLowerCase().includes(query);
}

function matchesFolderQuery(folder: ProjectFolder, query: string): boolean {
  if (!query) return true;
  return folder.title.toLowerCase().includes(query);
}

export function buildProjectFolderView(input: {
  folders: ProjectFolder[];
  projects: Project[];
  status: ProjectStatus | 'all';
  search: string;
}): ProjectFolderView {
  const query = input.search.trim().toLowerCase();
  const filtering = query.length > 0 || input.status !== 'all';
  const folders = [...input.folders].sort((left, right) =>
    left.title.localeCompare(right.title, undefined, { sensitivity: 'base' })
  );
  const projects = input.projects.map((project) => ({
    ...project,
    folderId: normalizeFolderId(project.folderId),
  }));

  const groups: FolderProjectGroup[] = [];

  for (const folder of folders) {
    const members = projects.filter((project) => project.folderId === folder.id).sort(byUpdatedDesc);
    const titleMatches = matchesFolderQuery(folder, query);
    const visible = members.filter((project) => {
      if (!matchesStatus(project, input.status)) return false;
      if (!query || titleMatches) return true;
      return matchesProjectQuery(project, query);
    });
    const show = !filtering || (query && titleMatches && input.status === 'all') || visible.length > 0;
    if (!show) continue;
    groups.push({
      folder,
      projects: visible,
      totalCount: members.length,
      stats: calculateFolderStats(members),
    });
  }

  const loose = projects.filter((project) => project.folderId === null).sort(byUpdatedDesc);
  const looseVisible = loose.filter(
    (project) => matchesStatus(project, input.status) && matchesProjectQuery(project, query)
  );

  return {
    folders: groups,
    looseProjects: folders.length === 0 || !filtering || looseVisible.length > 0 ? looseVisible : [],
    looseTotalCount: loose.length,
    flat: folders.length === 0,
  };
}

export function folderIdsMatchingSearch(
  view: ProjectFolderView,
  search: string
): string[] {
  if (!search.trim()) return [];
  return view.folders.map((group) => group.folder.id);
}
