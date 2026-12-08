import { describe, expect, it } from 'vitest';
import type { Project, ProjectFolder } from '@/entities/project/model/types';
import { buildProjectFolderView } from '@/shared/lib/planner/project-folder-view';

function folder(id: string, title: string): ProjectFolder {
  return { id, title, createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z' };
}

function project(id: string, extra: Partial<Project> = {}): Project {
  return {
    id,
    title: id,
    description: '',
    status: 'active',
    priority: 'medium',
    folderId: null,
    nextAction: '',
    progress: 0,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-02T00:00:00.000Z',
    ...extra,
  };
}

const folders = [folder('b', 'Brim Systems'), folder('a', 'PacificVido')];

describe('buildProjectFolderView', () => {
  it('sorts folders by title and projects by updatedAt', () => {
    const view = buildProjectFolderView({
      folders,
      projects: [
        project('old', { folderId: 'a', updatedAt: '2026-12-01T00:00:00.000Z' }),
        project('new', { folderId: 'a', updatedAt: '2026-12-05T00:00:00.000Z' }),
        project('loose'),
      ],
      status: 'all',
      search: '',
    });

    expect(view.flat).toBe(false);
    expect(view.folders.map((group) => group.folder.title)).toEqual(['Brim Systems', 'PacificVido']);
    expect(view.folders[1]?.projects.map((item) => item.id)).toEqual(['new', 'old']);
    expect(view.looseProjects.map((item) => item.id)).toEqual(['loose']);
  });

  it('keeps a flat list when the user has no folders', () => {
    const view = buildProjectFolderView({
      folders: [],
      projects: [project('one'), project('two', { status: 'paused' })],
      status: 'paused',
      search: '',
    });

    expect(view.flat).toBe(true);
    expect(view.folders).toEqual([]);
    expect(view.looseProjects.map((item) => item.id)).toEqual(['two']);
  });

  it('shows an empty folder until a status filter or search hides it', () => {
    const all = buildProjectFolderView({ folders, projects: [], status: 'all', search: '' });
    const active = buildProjectFolderView({ folders, projects: [], status: 'active', search: '' });
    expect(all.folders).toHaveLength(2);
    expect(all.folders[0]?.projects).toEqual([]);
    expect(active.folders).toEqual([]);
  });

  it('matches a project inside its folder and a folder title with the status filter', () => {
    const projects = [
      project('backend', { title: 'Backend', folderId: 'a', status: 'active' }),
      project('paused', { title: 'Frontend', folderId: 'a', status: 'paused' }),
      project('other', { title: 'Billing', folderId: 'b', status: 'active' }),
    ];

    const byProject = buildProjectFolderView({ folders, projects, status: 'all', search: 'back' });
    expect(byProject.folders.map((group) => group.folder.id)).toEqual(['a']);
    expect(byProject.folders[0]?.projects.map((item) => item.id)).toEqual(['backend']);

    const byFolder = buildProjectFolderView({ folders, projects, status: 'active', search: 'pacific' });
    expect(byFolder.folders.map((group) => group.folder.id)).toEqual(['a']);
    expect(byFolder.folders[0]?.projects.map((item) => item.id)).toEqual(['backend']);
    expect(byFolder.folders[0]?.stats.count).toBe(2);
  });
});
