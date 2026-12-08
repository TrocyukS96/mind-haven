import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Project } from '@/entities/project/model/types';
import { create } from 'zustand';
import type { AppStore } from '@/shared/store/store-config';
import { createProjectsSlice } from '@/shared/store/slices/projects-slice';
import { resetProjectWriteGuard } from '@/shared/store/slices/project-write-guard';

const requests = vi.hoisted(() => ({
  createProjectRequest: vi.fn(),
  updateProjectRequest: vi.fn(),
  deleteProjectRequest: vi.fn(),
  createProjectFolderRequest: vi.fn(),
  updateProjectFolderRequest: vi.fn(),
  deleteProjectFolderRequest: vi.fn(),
}));

vi.mock('@/entities/planner/lib/resolve-planner-api', () => ({
  isPlannerApiEnabled: () => true,
}));

vi.mock('@/entities/project/api/project-client', () => ({
  createProjectRequest: requests.createProjectRequest,
  updateProjectRequest: requests.updateProjectRequest,
  deleteProjectRequest: requests.deleteProjectRequest,
  createProjectNoteRequest: vi.fn(),
  deleteProjectNoteRequest: vi.fn(),
}));

vi.mock('@/entities/project/api/project-folder-client', () => ({
  createProjectFolderRequest: requests.createProjectFolderRequest,
  updateProjectFolderRequest: requests.updateProjectFolderRequest,
  deleteProjectFolderRequest: requests.deleteProjectFolderRequest,
}));

vi.mock('@/entities/task-column/api/task-column-client', () => ({
  deleteTaskColumnRequest: vi.fn(),
  reorderTaskColumnsRequest: vi.fn(),
  updateTaskColumnRequest: vi.fn(),
}));

function project(extra: Partial<Project> = {}): Project {
  return {
    id: 'project-1',
    title: 'Backend',
    description: 'Database',
    status: 'active',
    priority: 'medium',
    folderId: null,
    nextAction: 'Ship',
    progress: 40,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-02T00:00:00.000Z',
    ...extra,
  };
}

function setup() {
  return create<AppStore>()((...args) => ({
    ...createProjectsSlice(...args),
    recordActivity: async () => undefined,
  }) as unknown as AppStore);
}

describe('project folder store sync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetProjectWriteGuard();
  });

  it('does not keep a project created only locally when the server rejects it', async () => {
    requests.createProjectRequest.mockRejectedValue(new Error('FOLDER_NOT_FOUND'));
    const store = setup();

    await expect(store.getState().addProject({ title: 'Backend', folderId: 'missing' })).rejects.toThrow(
      'FOLDER_NOT_FOUND'
    );
    expect(store.getState().projects).toEqual([]);
  });

  it('moves a project after the server confirms and ignores a repeat of the current folder', async () => {
    const store = setup();
    store.setState({
      projects: [project({ folderId: 'folder-a' })],
      projectFolders: [{ id: 'folder-a', title: 'A', createdAt: '', updatedAt: '' }],
    });
    requests.updateProjectRequest.mockImplementation(async (_id: string, updates: Partial<Project>) =>
      project({ folderId: 'folder-a', ...updates, progress: 40, title: 'Backend' })
    );

    await store.getState().moveProjectToFolder('project-1', 'folder-a');
    expect(requests.updateProjectRequest).not.toHaveBeenCalled();

    await store.getState().moveProjectToFolder('project-1', 'folder-b');
    expect(store.getState().projects[0]).toMatchObject({
      folderId: 'folder-b',
      title: 'Backend',
      progress: 40,
      description: 'Database',
    });
  });

  it('restores the previous folder when the server rejects a move', async () => {
    const store = setup();
    store.setState({ projects: [project({ folderId: null })] });
    requests.updateProjectRequest.mockRejectedValue(new Error('FOLDER_NOT_FOUND'));

    await expect(store.getState().moveProjectToFolder('project-1', 'folder-b')).rejects.toThrow('FOLDER_NOT_FOUND');
    expect(store.getState().projects[0]?.folderId).toBeNull();
  });

  it('restores folder membership when deleting a folder fails', async () => {
    const store = setup();
    store.setState({
      projects: [project({ id: 'project-1', folderId: 'folder-a' }), project({ id: 'project-2', folderId: 'folder-a' })],
      projectFolders: [{ id: 'folder-a', title: 'PacificVido', createdAt: '', updatedAt: '' }],
    });
    requests.deleteProjectFolderRequest.mockRejectedValue(new Error('SAVE_FAILED'));

    await expect(store.getState().deleteProjectFolder('folder-a')).rejects.toThrow('SAVE_FAILED');
    expect(store.getState().projectFolders.map((folder) => folder.id)).toEqual(['folder-a']);
    expect(store.getState().projects.map((item) => item.folderId)).toEqual(['folder-a', 'folder-a']);
  });

  it('keeps every project when a folder is deleted', async () => {
    const store = setup();
    store.setState({
      projects: [
        project({ id: 'project-1', folderId: 'folder-a', progress: 80 }),
        project({ id: 'project-2', folderId: 'folder-a', title: 'Frontend' }),
        project({ id: 'project-3', folderId: null, title: 'Loose' }),
      ],
      projectFolders: [{ id: 'folder-a', title: 'PacificVido', createdAt: '', updatedAt: '' }],
    });
    requests.deleteProjectFolderRequest.mockResolvedValue({
      folderId: 'folder-a',
      detachedProjectIds: ['project-1', 'project-2'],
    });

    await store.getState().deleteProjectFolder('folder-a');

    expect(store.getState().projectFolders).toEqual([]);
    expect(store.getState().projects.map((item) => [item.id, item.folderId, item.progress])).toEqual([
      ['project-1', null, 80],
      ['project-2', null, 40],
      ['project-3', null, 40],
    ]);
  });

  it('does not let an older failed move roll back a newer folder', async () => {
    let rejectFirst: (error: Error) => void = () => undefined;
    const first = new Promise<Project>((_resolve, reject) => {
      rejectFirst = reject;
    });
    requests.updateProjectRequest.mockImplementationOnce(() => first);
    requests.updateProjectRequest.mockImplementationOnce(async (_id: string, updates: Partial<Project>) =>
      project({ folderId: null, ...updates })
    );
    const store = setup();
    store.setState({ projects: [project({ folderId: null })] });

    const older = store.getState().moveProjectToFolder('project-1', 'folder-a');
    const newer = store.getState().moveProjectToFolder('project-1', 'folder-b');
    rejectFirst(new Error('FOLDER_NOT_FOUND'));

    await expect(older).rejects.toThrow('FOLDER_NOT_FOUND');
    await newer;
    expect(store.getState().projects[0]?.folderId).toBe('folder-b');
    expect(store.getState().projects[0]?.title).toBe('Backend');
  });

  it('ignores an older successful response after a newer move', async () => {
    let resolveFirst: (value: Project) => void = () => undefined;
    const first = new Promise<Project>((resolve) => {
      resolveFirst = resolve;
    });
    requests.updateProjectRequest.mockImplementationOnce(() => first);
    requests.updateProjectRequest.mockImplementationOnce(async () => project({ folderId: 'folder-b' }));
    const store = setup();
    store.setState({ projects: [project({ folderId: null, status: 'active' })] });

    const older = store.getState().moveProjectToFolder('project-1', 'folder-a');
    const newer = store.getState().moveProjectToFolder('project-1', 'folder-b');
    resolveFirst(project({ folderId: 'folder-a', title: 'Stale', status: 'archived' }));
    await older;
    await newer;

    expect(store.getState().projects[0]).toMatchObject({
      folderId: 'folder-b',
      status: 'active',
      title: 'Backend',
    });
  });

  it('keeps a newer status when an older folder move fails', async () => {
    let rejectFolder: (error: Error) => void = () => undefined;
    const folderRequest = new Promise<Project>((_resolve, reject) => {
      rejectFolder = reject;
    });
    requests.updateProjectRequest.mockImplementationOnce(() => folderRequest);
    requests.updateProjectRequest.mockImplementationOnce(async (_id: string, updates: Partial<Project>) =>
      project({ folderId: null, status: 'active', ...updates })
    );
    const store = setup();
    store.setState({ projects: [project({ folderId: null, status: 'active' })] });

    const folderMove = store.getState().moveProjectToFolder('project-1', 'folder-a');
    const statusUpdate = store.getState().updateProject('project-1', { status: 'paused' });
    rejectFolder(new Error('FOLDER_NOT_FOUND'));

    await expect(folderMove).rejects.toThrow('FOLDER_NOT_FOUND');
    await statusUpdate;
    expect(store.getState().projects[0]).toMatchObject({ folderId: null, status: 'paused' });
  });

  it('sends a later move only after the earlier project write settles', async () => {
    let releaseFirst: (value: Project) => void = () => undefined;
    const first = new Promise<Project>((resolve) => {
      releaseFirst = resolve;
    });
    requests.updateProjectRequest.mockImplementationOnce(() => first);
    requests.updateProjectRequest.mockImplementationOnce(async () => project({ folderId: 'folder-b' }));
    const store = setup();
    store.setState({ projects: [project({ folderId: null })] });

    const older = store.getState().moveProjectToFolder('project-1', 'folder-a');
    const newer = store.getState().moveProjectToFolder('project-1', 'folder-b');
    await Promise.resolve();
    expect(requests.updateProjectRequest).toHaveBeenCalledTimes(1);

    releaseFirst(project({ folderId: 'folder-a' }));
    await older;
    await newer;
    expect(requests.updateProjectRequest).toHaveBeenCalledTimes(2);
    expect(requests.updateProjectRequest.mock.calls[1]?.[1]).toMatchObject({ folderId: 'folder-b' });
    expect(store.getState().projects[0]?.folderId).toBe('folder-b');
  });

  it('does not restore membership over a newer move when folder deletion fails', async () => {
    let rejectDelete: (error: Error) => void = () => undefined;
    requests.deleteProjectFolderRequest.mockImplementation(
      () =>
        new Promise<never>((_resolve, reject) => {
          rejectDelete = reject;
        })
    );
    requests.updateProjectRequest.mockImplementation(async (_id: string, updates: Partial<Project>) =>
      project({ folderId: null, progress: 80, ...updates })
    );
    const store = setup();
    store.setState({
      projects: [project({ folderId: 'folder-a', progress: 80 })],
      projectFolders: [{ id: 'folder-a', title: 'PacificVido', createdAt: '', updatedAt: '' }],
    });

    const deleting = store.getState().deleteProjectFolder('folder-a');
    const moving = store.getState().moveProjectToFolder('project-1', 'folder-b');
    await vi.waitFor(() => expect(requests.deleteProjectFolderRequest).toHaveBeenCalledTimes(1));
    expect(requests.updateProjectRequest).not.toHaveBeenCalled();

    rejectDelete(new Error('SAVE_FAILED'));
    await expect(deleting).rejects.toThrow('SAVE_FAILED');
    await moving;

    expect(store.getState().projects[0]).toMatchObject({ folderId: 'folder-b', progress: 80 });
    expect(store.getState().projectFolders.map((folder) => folder.id)).toEqual(['folder-a']);
  });
});
