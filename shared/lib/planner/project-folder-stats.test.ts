import { describe, expect, it } from 'vitest';
import type { Project } from '@/entities/project/model/types';
import { calculateFolderStats } from '@/shared/lib/planner/project-folder-stats';
import { buildProjectFolderView } from '@/shared/lib/planner/project-folder-view';

function project(id: string, extra: Partial<Project> = {}): Project {
  return {
    id,
    title: id,
    description: '',
    status: 'active',
    priority: 'medium',
    folderId: 'folder-1',
    nextAction: '',
    progress: 0,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...extra,
  };
}

describe('calculateFolderStats', () => {
  it('returns zero progress for an empty folder', () => {
    expect(calculateFolderStats([])).toEqual({ count: 0, progress: 0, archivedOnly: false });
  });

  it('uses the only project progress', () => {
    expect(calculateFolderStats([project('backend', { progress: 80 })])).toEqual({
      count: 1,
      progress: 80,
      archivedOnly: false,
    });
  });

  it('averages several projects and rounds to an integer', () => {
    const stats = calculateFolderStats([
      project('backend', { progress: 80 }),
      project('frontend', { progress: 60 }),
      project('video', { progress: 40 }),
    ]);
    expect(stats.progress).toBe(60);
    expect(stats.count).toBe(3);

    expect(
      calculateFolderStats([
        project('a', { progress: 10 }),
        project('b', { progress: 10 }),
        project('c', { progress: 11 }),
      ]).progress
    ).toBe(10);
    expect(
      calculateFolderStats([
        project('a', { progress: 1 }),
        project('b', { progress: 2 }),
      ]).progress
    ).toBe(2);
  });

  it('excludes archived projects and reports an archived-only folder', () => {
    expect(
      calculateFolderStats([
        project('active', { progress: 80, status: 'active' }),
        project('paused', { progress: 40, status: 'paused' }),
        project('done', { progress: 100, status: 'completed' }),
        project('old', { progress: 5, status: 'archived' }),
      ])
    ).toEqual({ count: 4, progress: 73, archivedOnly: false });

    expect(
      calculateFolderStats([
        project('old', { progress: 90, status: 'archived' }),
        project('older', { progress: 10, status: 'archived' }),
      ])
    ).toEqual({ count: 2, progress: 0, archivedOnly: true });
  });

  it('keeps folder progress independent from a status filter', () => {
    const folders = [{ id: 'folder-1', title: 'PacificVido', createdAt: '', updatedAt: '' }];
    const projects = [
      project('backend', { progress: 80, status: 'active', updatedAt: '2026-12-03T00:00:00.000Z' }),
      project('frontend', { progress: 20, status: 'paused', updatedAt: '2026-12-02T00:00:00.000Z' }),
      project('old', { progress: 100, status: 'archived', updatedAt: '2026-12-01T00:00:00.000Z' }),
    ];
    const all = buildProjectFolderView({ folders, projects, status: 'all', search: '' });
    const active = buildProjectFolderView({ folders, projects, status: 'active', search: '' });

    expect(all.folders[0]?.stats).toEqual({ count: 3, progress: 50, archivedOnly: false });
    expect(active.folders[0]?.stats).toEqual(all.folders[0]?.stats);
    expect(active.folders[0]?.projects.map((item) => item.id)).toEqual(['backend']);
    expect(active.folders[0]?.totalCount).toBe(3);
  });
});
