import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PlannerHttpError } from '@/shared/lib/planner/planner-error';

interface FolderRow {
  id: string;
  userId: string;
  title: string;
  titleKey: string;
  createdAt: Date;
  updatedAt: Date;
}

interface ProjectRow {
  id: string;
  userId: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  startDate: Date | null;
  plannedEnd: Date | null;
  color: string | null;
  icon: string | null;
  goalId: string | null;
  folderId: string | null;
  nextAction: string;
  progress: number;
  createdAt: Date;
  updatedAt: Date;
}

const { db, reset } = vi.hoisted(() => {
  const db = {
    folders: [] as FolderRow[],
    projects: [] as ProjectRow[],
    tasks: [] as Array<{ id: string; userId: string; projectId: string | null; title: string }>,
    notes: [] as Array<{ id: string; userId: string; projectId: string; content: string }>,
    forceUniqueViolation: false,
    projectDeletes: 0,
    taskDeletes: 0,
    noteDeletes: 0,
  };

  const reset = () => {
    db.folders = [];
    db.projects = [];
    db.tasks = [];
    db.notes = [];
    db.forceUniqueViolation = false;
    db.projectDeletes = 0;
    db.taskDeletes = 0;
    db.noteDeletes = 0;
  };

  return { db, reset };
});

function matches(row: object, where: Record<string, unknown> | undefined): boolean {
  if (!where) return true;
  return Object.entries(where).every(([key, value]) => {
    if (key === 'NOT' && value && typeof value === 'object') {
      return !matches(row, value as Record<string, unknown>);
    }
    if (value && typeof value === 'object' && 'in' in value) {
      return (value as { in: unknown[] }).in.includes((row as Record<string, unknown>)[key]);
    }
    return (row as Record<string, unknown>)[key] === value;
  });
}

function cloneProject(row: ProjectRow): ProjectRow {
  return {
    ...row,
    startDate: row.startDate ? new Date(row.startDate) : null,
    plannedEnd: row.plannedEnd ? new Date(row.plannedEnd) : null,
    createdAt: new Date(row.createdAt),
    updatedAt: new Date(row.updatedAt),
  };
}

const prisma: any = {
  projectFolder: {
    findMany: async ({ where }: { where?: Record<string, unknown> }) =>
      db.folders.filter((row) => matches(row, where)),
    findFirst: async ({ where }: { where?: Record<string, unknown> }) =>
      db.folders.find((row) => matches(row, where)) ?? null,
    create: async ({ data }: { data: Omit<FolderRow, 'id' | 'createdAt' | 'updatedAt'> & { id?: string } }) => {
      if (db.forceUniqueViolation || db.folders.some((row) => row.userId === data.userId && row.titleKey === data.titleKey)) {
        throw { code: 'P2002' };
      }
      const now = new Date();
      const row: FolderRow = {
        id: data.id ?? `folder-${db.folders.length + 1}`,
        userId: data.userId,
        title: data.title,
        titleKey: data.titleKey,
        createdAt: now,
        updatedAt: now,
      };
      db.folders.push(row);
      return row;
    },
    update: async ({ where, data }: { where: { id: string }; data: Partial<FolderRow> }) => {
      const row = db.folders.find((item) => item.id === where.id);
      if (!row) throw { code: 'P2025' };
      if (
        db.forceUniqueViolation ||
        db.folders.some((item) => item.id !== row.id && item.userId === row.userId && item.titleKey === data.titleKey)
      ) {
        throw { code: 'P2002' };
      }
      Object.assign(row, data, { updatedAt: new Date() });
      return row;
    },
    delete: async ({ where }: { where: { id: string } }) => {
      const index = db.folders.findIndex((item) => item.id === where.id);
      if (index < 0) throw { code: 'P2025' };
      const [row] = db.folders.splice(index, 1);
      return row;
    },
  },
  project: {
    findMany: async ({ where }: { where?: Record<string, unknown> }) =>
      db.projects.filter((row) => matches(row, where)).map(cloneProject),
    findFirst: async ({ where }: { where?: Record<string, unknown> }) => {
      const row = db.projects.find((item) => matches(item, where));
      return row ? cloneProject(row) : null;
    },
    create: async ({ data }: { data: ProjectRow }) => {
      if (data.folderId && !db.folders.some((folder) => folder.id === data.folderId)) {
        throw { code: 'P2003' };
      }
      const row = cloneProject({ ...data, createdAt: new Date(), updatedAt: new Date() });
      db.projects.push(row);
      return cloneProject(row);
    },
    update: async ({ where, data }: { where: { id: string }; data: Partial<ProjectRow> }) => {
      const row = db.projects.find((item) => item.id === where.id);
      if (!row) throw { code: 'P2025' };
      if (data.folderId && !db.folders.some((folder) => folder.id === data.folderId)) {
        throw { code: 'P2003' };
      }
      for (const [key, value] of Object.entries(data)) {
        if (value !== undefined) (row as unknown as Record<string, unknown>)[key] = value;
      }
      row.updatedAt = new Date();
      return cloneProject(row);
    },
    updateMany: async ({ where, data }: { where?: Record<string, unknown>; data: Partial<ProjectRow> }) => {
      const rows = db.projects.filter((row) => matches(row, where));
      for (const row of rows) Object.assign(row, data);
      return { count: rows.length };
    },
    delete: async () => {
      db.projectDeletes += 1;
    },
  },
  task: {
    deleteMany: async () => {
      db.taskDeletes += 1;
    },
  },
  projectNote: {
    deleteMany: async () => {
      db.noteDeletes += 1;
    },
  },
  goal: {
    findFirst: async () => null,
  },
  $transaction: async (fn: (tx: typeof prisma) => Promise<unknown>) => {
    const snapshot = {
      folders: db.folders.map((row) => ({ ...row })),
      projects: db.projects.map(cloneProject),
      tasks: db.tasks.map((row) => ({ ...row })),
      notes: db.notes.map((row) => ({ ...row })),
    };
    try {
      return await fn(prisma);
    } catch (error) {
      db.folders = snapshot.folders;
      db.projects = snapshot.projects;
      db.tasks = snapshot.tasks;
      db.notes = snapshot.notes;
      throw error;
    }
  },
};

vi.mock('@/shared/lib/db', () => ({
  get prisma() {
    return prisma;
  },
}));

const { createProjectFolder, deleteProjectFolder, updateProjectFolder } = await import(
  '@/shared/lib/planner/project-folder-service'
);
const { createProject, updateProject } = await import('@/shared/lib/planner/project-service');

function seedProject(extra: Partial<ProjectRow> = {}): ProjectRow {
  const row: ProjectRow = {
    id: 'project-1',
    userId: 'user-a',
    title: 'Backend',
    description: 'Database',
    status: 'active',
    priority: 'medium',
    startDate: null,
    plannedEnd: null,
    color: null,
    icon: null,
    goalId: 'goal-1',
    folderId: null,
    nextAction: 'Ship',
    progress: 40,
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
    updatedAt: new Date('2026-12-02T00:00:00.000Z'),
    ...extra,
  };
  db.projects.push(row);
  return row;
}

describe('project folder service', () => {
  beforeEach(reset);

  it('creates, trims, and renames a folder', async () => {
    const created = await createProjectFolder('user-a', { title: '  PacificVido  ' });
    expect(created.title).toBe('PacificVido');
    const renamed = await updateProjectFolder('user-a', created.id, { title: 'PacificVido Platform' });
    expect(renamed.title).toBe('PacificVido Platform');
    expect(db.folders[0]?.titleKey).toBe('pacificvido platform');
  });

  it('rejects empty, blank, and too long titles', async () => {
    await expect(createProjectFolder('user-a', { title: '' })).rejects.toMatchObject({
      message: 'FOLDER_TITLE_REQUIRED',
      status: 400,
    });
    await expect(createProjectFolder('user-a', { title: '   ' })).rejects.toMatchObject({
      message: 'FOLDER_TITLE_REQUIRED',
    });
    await expect(createProjectFolder('user-a', { title: 'a'.repeat(101) })).rejects.toMatchObject({
      message: 'FOLDER_TITLE_TOO_LONG',
    });
    expect(db.folders).toHaveLength(0);
  });

  it('rejects duplicate titles for one user, including a different case, and allows them for another user', async () => {
    await createProjectFolder('user-a', { title: 'PacificVido' });
    await expect(createProjectFolder('user-a', { title: 'pacificvido' })).rejects.toBeInstanceOf(PlannerHttpError);
    const other = await createProjectFolder('user-b', { title: 'PacificVido' });
    expect(other.title).toBe('PacificVido');
    expect(db.folders).toHaveLength(2);
  });

  it('maps a unique constraint raised during a race to a conflict', async () => {
    await createProjectFolder('user-a', { title: 'PacificVido' });
    db.forceUniqueViolation = true;
    await expect(createProjectFolder('user-a', { title: 'Other' })).rejects.toMatchObject({
      message: 'FOLDER_TITLE_TAKEN',
      status: 409,
    });
    expect(db.folders).toHaveLength(1);
  });

  it('deletes an empty folder', async () => {
    const folder = await createProjectFolder('user-a', { title: 'Empty' });
    await expect(deleteProjectFolder('user-a', folder.id)).resolves.toEqual({
      folderId: folder.id,
      detachedProjectIds: [],
    });
    expect(db.folders).toHaveLength(0);
  });

  it('detaches projects and preserves tasks, notes, goals, and progress', async () => {
    const folder = await createProjectFolder('user-a', { title: 'PacificVido' });
    seedProject({ id: 'project-1', folderId: folder.id, goalId: 'goal-1', progress: 80 });
    seedProject({ id: 'project-2', folderId: folder.id, title: 'Frontend' });
    db.tasks.push({ id: 'task-1', userId: 'user-a', projectId: 'project-1', title: 'Migrate' });
    db.notes.push({ id: 'note-1', userId: 'user-a', projectId: 'project-1', content: 'Keep' });

    const result = await deleteProjectFolder('user-a', folder.id);

    expect(result.detachedProjectIds.sort()).toEqual(['project-1', 'project-2']);
    expect(db.folders).toHaveLength(0);
    expect(db.projects.map((project) => project.folderId)).toEqual([null, null]);
    expect(db.projects.map((project) => project.id).sort()).toEqual(['project-1', 'project-2']);
    expect(db.projects[0]).toMatchObject({ goalId: 'goal-1', progress: 80, title: 'Backend' });
    expect(db.tasks).toEqual([{ id: 'task-1', userId: 'user-a', projectId: 'project-1', title: 'Migrate' }]);
    expect(db.notes).toEqual([{ id: 'note-1', userId: 'user-a', projectId: 'project-1', content: 'Keep' }]);
    expect(db.projectDeletes).toBe(0);
    expect(db.taskDeletes).toBe(0);
    expect(db.noteDeletes).toBe(0);
  });

  it('does not delete another user folder', async () => {
    const folder = await createProjectFolder('user-a', { title: 'PacificVido' });
    await expect(deleteProjectFolder('user-b', folder.id)).rejects.toMatchObject({
      message: 'FOLDER_NOT_FOUND',
      status: 404,
    });
    expect(db.folders).toHaveLength(1);
  });
});

describe('project folder assignment', () => {
  beforeEach(reset);

  it('creates a project inside a folder and without one', async () => {
    const folder = await createProjectFolder('user-a', { title: 'PacificVido' });
    const inside = await createProject('user-a', {
      id: 'project-inside',
      title: 'Backend',
      description: '',
      status: 'active',
      priority: 'medium',
      folderId: folder.id,
      nextAction: '',
      progress: 0,
      createdAt: '',
      updatedAt: '',
    });
    const loose = await createProject('user-a', {
      id: 'project-loose',
      title: 'Loose',
      description: '',
      status: 'active',
      priority: 'medium',
      folderId: null,
      nextAction: '',
      progress: 0,
      createdAt: '',
      updatedAt: '',
    });

    expect(inside.folderId).toBe(folder.id);
    expect(loose.folderId).toBeNull();
  });

  it('moves a project between folders and back out', async () => {
    const first = await createProjectFolder('user-a', { title: 'PacificVido' });
    const second = await createProjectFolder('user-a', { title: 'Brim Systems' });
    seedProject({ folderId: null, progress: 55 });

    const moved = await updateProject('user-a', 'project-1', { folderId: first.id }, { folderIdIncluded: true });
    const movedAgain = await updateProject('user-a', 'project-1', { folderId: second.id }, { folderIdIncluded: true });
    const extracted = await updateProject('user-a', 'project-1', { folderId: null }, { folderIdIncluded: true });

    expect(moved.folderId).toBe(first.id);
    expect(movedAgain.folderId).toBe(second.id);
    expect(extracted.folderId).toBeNull();
    expect(extracted).toMatchObject({ title: 'Backend', progress: 55, goalId: 'goal-1' });
  });

  it('keeps the current folder when folderId is absent and when other fields change', async () => {
    const folder = await createProjectFolder('user-a', { title: 'PacificVido' });
    seedProject({ folderId: folder.id, progress: 55 });

    const renamed = await updateProject('user-a', 'project-1', { title: 'Backend API' });
    const paused = await updateProject('user-a', 'project-1', { status: 'paused' });

    expect(renamed.folderId).toBe(folder.id);
    expect(paused.folderId).toBe(folder.id);
    expect(paused.status).toBe('paused');
    expect(db.projects[0]?.progress).toBe(55);
  });

  it('does not change membership for a missing folder, another user folder, or an invalid id', async () => {
    const own = await createProjectFolder('user-a', { title: 'PacificVido' });
    const foreign = await createProjectFolder('user-b', { title: 'Secret' });
    seedProject({ folderId: own.id });

    await expect(
      updateProject('user-a', 'project-1', { folderId: 'missing-folder' }, { folderIdIncluded: true })
    ).rejects.toMatchObject({ message: 'FOLDER_NOT_FOUND' });
    await expect(
      updateProject('user-a', 'project-1', { folderId: foreign.id }, { folderIdIncluded: true })
    ).rejects.toMatchObject({ message: 'FOLDER_NOT_FOUND' });
    await expect(
      updateProject('user-a', 'project-1', { folderId: 'null' }, { folderIdIncluded: true })
    ).rejects.toMatchObject({ message: 'INVALID_FOLDER', status: 400 });

    expect(db.projects[0]?.folderId).toBe(own.id);
    expect(db.projects[0]?.progress).toBe(40);
  });
});
