import { describe, expect, it } from 'vitest';
import { folderDropId, looseDropId, projectDragId, resolveProjectDrop } from '@/features/project/lib/project-dnd';

describe('resolveProjectDrop', () => {
  it('moves a project from the loose group into a folder', () => {
    expect(
      resolveProjectDrop({
        activeId: projectDragId('project-1'),
        overId: folderDropId('folder-a'),
        currentFolderId: null,
      })
    ).toEqual({ projectId: 'project-1', folderId: 'folder-a' });
  });

  it('moves a project from one folder to another', () => {
    expect(
      resolveProjectDrop({
        activeId: projectDragId('project-1'),
        overId: folderDropId('folder-b'),
        currentFolderId: 'folder-a',
      })
    ).toEqual({ projectId: 'project-1', folderId: 'folder-b' });
  });

  it('moves a project from a folder into the loose group', () => {
    expect(
      resolveProjectDrop({
        activeId: projectDragId('project-1'),
        overId: looseDropId(),
        currentFolderId: 'folder-a',
      })
    ).toEqual({ projectId: 'project-1', folderId: null });
  });

  it('ignores a drop on the current folder', () => {
    expect(
      resolveProjectDrop({
        activeId: projectDragId('project-1'),
        overId: folderDropId('folder-a'),
        currentFolderId: 'folder-a',
      })
    ).toBeNull();
  });

  it('ignores a cancelled drag with no drop target', () => {
    expect(
      resolveProjectDrop({
        activeId: projectDragId('project-1'),
        overId: null,
        currentFolderId: null,
      })
    ).toBeNull();
  });

  it('ignores a drop outside a folder zone', () => {
    expect(
      resolveProjectDrop({
        activeId: projectDragId('project-1'),
        overId: 'project-drag:project-2',
        currentFolderId: null,
      })
    ).toBeNull();
  });

  it('ignores an invalid drag id', () => {
    expect(
      resolveProjectDrop({
        activeId: 'card-project-1',
        overId: folderDropId('folder-a'),
        currentFolderId: null,
      })
    ).toBeNull();
    expect(
      resolveProjectDrop({
        activeId: undefined,
        overId: looseDropId(),
        currentFolderId: 'folder-a',
      })
    ).toBeNull();
  });
});
