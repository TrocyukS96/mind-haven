import { buildActivityInput } from '@/entities/activity/lib/build-activity-input';
import type { Project, ProjectCreateInput, ProjectFolder, ProjectNote } from '@/entities/project/model/types';
import type { TaskColumn, TaskColumnKind, TaskColumnPatch } from '@/entities/task-column/model/types';
import {
  createProjectFolderRequest,
  deleteProjectFolderRequest,
  updateProjectFolderRequest,
} from '@/entities/project/api/project-folder-client';
import {
  createProjectNoteRequest,
  createProjectRequest,
  deleteProjectNoteRequest,
  deleteProjectRequest,
  updateProjectRequest,
} from '@/entities/project/api/project-client';
import {
  deleteTaskColumnRequest,
  reorderTaskColumnsRequest,
  updateTaskColumnRequest,
} from '@/entities/task-column/api/task-column-client';
import { isPlannerApiEnabled } from '@/entities/planner/lib/resolve-planner-api';
import { calculateCompletionProgress, tasksForProject } from '@/shared/lib/planner/calculate-progress';
import { normalizeFolderId, normalizeStoredProject, sameFolder } from '@/shared/lib/planner/project-folder-rules';
import { afterProjectWrites, claimProjectFields, enqueueProjectWrite, projectFieldOwned } from './project-write-guard';
import { StateCreator } from 'zustand';
import type { AppStore } from '../store-config';

export interface ProjectsSlice {
  projects: Project[];
  projectFolders: ProjectFolder[];
  projectFolderOwnerId: string | null;
  projectNotes: Record<string, ProjectNote[]>;
  taskColumns: TaskColumn[];

  addProject: (input: ProjectCreateInput) => Promise<string>;
  updateProject: (id: string, updates: Partial<Project>) => Promise<void>;
  deleteProject: (id: string, mode?: 'detach' | 'unlink') => void;
  archiveProject: (id: string) => Promise<void>;
  refreshProjectProgress: (projectId: string) => void;
  addProjectFolder: (title: string) => Promise<ProjectFolder>;
  updateProjectFolder: (id: string, title: string) => Promise<ProjectFolder>;
  deleteProjectFolder: (id: string) => Promise<void>;
  moveProjectToFolder: (projectId: string, folderId: string | null) => Promise<void>;
  replaceProjectFolders: (folders: ProjectFolder[]) => void;

  addProjectNote: (projectId: string, content: string) => void;
  removeProjectNote: (projectId: string, noteId: string) => void;

  addTaskColumn: (
    title: string,
    kind?: TaskColumnKind,
    dateFrom?: string,
    dateTo?: string,
    serverColumn?: TaskColumn
  ) => TaskColumn | undefined;
  replaceTaskColumns: (columns: TaskColumn[], scope?: 'active' | 'archived') => void;
  updateTaskColumn: (id: string, updates: TaskColumnPatch) => Promise<void>;
  reorderTaskColumns: (columnIds: string[]) => void;
  deleteTaskColumn: (
    id: string,
    transferOrOptions?: string | { transferToColumnId?: string; deleteTasks?: boolean }
  ) => Promise<void>;
  archiveTaskColumn: (id: string) => Promise<void>;
  restoreTaskColumn: (id: string) => Promise<void>;

  selectedProject: Project | null;
  projectFormFolderId: string | null;
  isProjectFormOpen: boolean;
  openProjectForm: (project?: Project, folderId?: string | null) => void;
  closeProjectForm: () => void;
}

function refreshLocalProjectProgress(
  set: (fn: (state: AppStore) => Partial<AppStore>) => void,
  get: () => AppStore,
  projectId: string
) {
  const tasks = tasksForProject(get().tasks, projectId);
  const progress = calculateCompletionProgress(tasks);
  set((state) => ({
    projects: state.projects.map((p) => (p.id === projectId ? { ...p, progress } : p)),
  }));
}

function patchOwnedFields(project: Project, source: Project, fields: readonly string[], token: number): Project {
  let changed = false;
  const next: Project = { ...project };
  for (const field of fields) {
    if (!projectFieldOwned(project.id, field, token)) continue;
    changed = true;
    (next as unknown as Record<string, unknown>)[field] = (source as unknown as Record<string, unknown>)[field];
  }
  return changed ? normalizeStoredProject(next) : project;
}

function applyProjectPatch(project: Project, updates: Partial<Project>): Project {
  const folderId =
    'folderId' in updates && updates.folderId !== undefined ? normalizeFolderId(updates.folderId) : project.folderId;
  return normalizeStoredProject({
    ...project,
    ...updates,
    folderId,
    updatedAt: new Date().toISOString(),
  });
}

function persistProjectDelete(id: string, mode: 'detach' | 'unlink') {
  if (!isPlannerApiEnabled()) return;
  void deleteProjectRequest(id, mode).catch(() => undefined);
}

export const createProjectsSlice: StateCreator<AppStore, [], [], ProjectsSlice> = (set, get) => ({
  projects: [],
  projectFolders: [],
  projectFolderOwnerId: null,
  projectNotes: {},
  taskColumns: [],
  selectedProject: null,
  projectFormFolderId: null,
  isProjectFormOpen: false,

  addProject: async (input) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    const now = new Date().toISOString();
    const project: Project = {
      id,
      title: input.title.trim(),
      description: input.description?.trim() ?? '',
      status: 'active',
      priority: input.priority ?? 'medium',
      startDate: input.startDate,
      plannedEnd: input.plannedEnd,
      color: input.color,
      icon: input.icon,
      goalId: input.goalId,
      folderId: normalizeFolderId(input.folderId),
      nextAction: input.nextAction?.trim() ?? '',
      progress: 0,
      createdAt: now,
      updatedAt: now,
    };

    const remember = (saved: Project) => {
      set((state) => ({
        projects: [saved, ...state.projects.filter((item) => item.id !== saved.id)],
      }));
      void get().recordActivity(
        buildActivityInput({
          type: 'PROJECT_CREATED',
          entityId: saved.id,
          title: saved.title,
          metadata: { goalId: saved.goalId },
          idempotencyKey: `project:${saved.id}:created`,
        })
      );
    };

    if (!isPlannerApiEnabled()) {
      remember(project);
      return id;
    }

    const saved = normalizeStoredProject(await createProjectRequest(project));
    remember(saved);
    return saved.id;
  },

  updateProject: async (id, updates) => {
    const previous = get().projects.find((p) => p.id === id);
    if (!previous) return;
    const fields = Object.keys(updates);
    const token = claimProjectFields(id, fields);
    const next = applyProjectPatch(previous, updates);
    set((state) => ({
      projects: state.projects.map((p) => (p.id === id ? next : p)),
    }));

    const record = () => {
      if (updates.status === 'completed' && previous.status !== 'completed') {
        void get().recordActivity(
          buildActivityInput({
            type: 'PROJECT_COMPLETED',
            entityId: id,
            title: previous.title ?? updates.title ?? '',
            idempotencyKey: `project:${id}:completed`,
          })
        );
        return;
      }

      if (updates.status === 'archived' && previous.status !== 'archived') {
        void get().recordActivity(
          buildActivityInput({
            type: 'PROJECT_ARCHIVED',
            entityId: id,
            title: previous.title,
            idempotencyKey: `project:${id}:archived`,
          })
        );
        return;
      }

      if (Object.keys(updates).length > 0) {
        void get().recordActivity(
          buildActivityInput({
            type: 'PROJECT_UPDATED',
            entityId: id,
            title: previous.title,
            idempotencyKey: `project:${id}:updated:${Date.now()}`,
          })
        );
      }
    };

    if (!isPlannerApiEnabled()) {
      record();
      return;
    }

    await enqueueProjectWrite(id, async () => {
      try {
        const saved = normalizeStoredProject(await updateProjectRequest(id, updates));
        let applied = false;
        set((state) => ({
          projects: state.projects.map((p) => {
            if (p.id !== id) return p;
            const patched = patchOwnedFields(p, saved, fields, token);
            if (patched !== p) applied = true;
            return patched;
          }),
        }));
        if (applied) record();
      } catch (error) {
        set((state) => ({
          projects: state.projects.map((p) => (p.id === id ? patchOwnedFields(p, previous, fields, token) : p)),
        }));
        throw error;
      }
    });
  },

  deleteProject: (id, mode = 'detach') => {
    set((state) => ({
      projects: state.projects.filter((p) => p.id !== id),
      tasks:
        mode === 'detach'
          ? state.tasks.map((t) => (t.projectId === id ? { ...t, projectId: undefined } : t))
          : state.tasks,
    }));
    persistProjectDelete(id, mode);
  },

  archiveProject: (id) => get().updateProject(id, { status: 'archived' }),

  addProjectFolder: async (title) => {
    if (!isPlannerApiEnabled()) {
      const trimmed = title.trim();
      if (!trimmed) throw new Error('FOLDER_TITLE_REQUIRED');
      if (trimmed.length > 100) throw new Error('FOLDER_TITLE_TOO_LONG');
      const duplicate = get().projectFolders.some((folder) => folder.title.trim().toLowerCase() === trimmed.toLowerCase());
      if (duplicate) throw new Error('FOLDER_TITLE_TAKEN');
      const now = new Date().toISOString();
      const folder: ProjectFolder = {
        id: `${Date.now()}-folder-${Math.random().toString(36).slice(2, 9)}`,
        title: trimmed,
        createdAt: now,
        updatedAt: now,
      };
      set((state) => ({ projectFolders: [...state.projectFolders, folder] }));
      return folder;
    }

    const folder = await createProjectFolderRequest(title);
    set((state) => ({
      projectFolders: state.projectFolders.some((item) => item.id === folder.id)
        ? state.projectFolders.map((item) => (item.id === folder.id ? folder : item))
        : [...state.projectFolders, folder],
    }));
    return folder;
  },

  updateProjectFolder: async (id, title) => {
    const previous = get().projectFolders.find((folder) => folder.id === id);
    if (!previous) throw new Error('FOLDER_NOT_FOUND');

    if (!isPlannerApiEnabled()) {
      const trimmed = title.trim();
      if (!trimmed) throw new Error('FOLDER_TITLE_REQUIRED');
      if (trimmed.length > 100) throw new Error('FOLDER_TITLE_TOO_LONG');
      const duplicate = get().projectFolders.some(
        (folder) => folder.id !== id && folder.title.trim().toLowerCase() === trimmed.toLowerCase()
      );
      if (duplicate) throw new Error('FOLDER_TITLE_TAKEN');
      const next = { ...previous, title: trimmed, updatedAt: new Date().toISOString() };
      set((state) => ({
        projectFolders: state.projectFolders.map((folder) => (folder.id === id ? next : folder)),
      }));
      return next;
    }

    const saved = await updateProjectFolderRequest(id, title);
    set((state) => ({
      projectFolders: state.projectFolders.map((folder) => (folder.id === id ? saved : folder)),
    }));
    return saved;
  },

  deleteProjectFolder: async (id) => {
    const previousFolder = get().projectFolders.find((folder) => folder.id === id);
    if (!previousFolder) throw new Error('FOLDER_NOT_FOUND');

    const membershipBefore = new Map(
      get()
        .projects.filter((project) => project.folderId === id)
        .map((project) => [project.id, project.folderId])
    );
    const localIds = [...membershipBefore.keys()];
    const detachTokens = new Map<string, number>();
    const rollbackTo = new Map<string, string | null>();

    const nullFolderMembership = (projectIds: Iterable<string>) => {
      const ids = new Set(projectIds);
      set((state) => ({
        projectFolders: state.projectFolders.filter((folder) => folder.id !== id),
        projects: state.projects.map((project) => {
          const token = detachTokens.get(project.id);
          if (token !== undefined) {
            if (!projectFieldOwned(project.id, 'folderId', token)) return project;
            return normalizeStoredProject({ ...project, folderId: null });
          }
          if (project.folderId === id || (ids.has(project.id) && project.folderId === null)) {
            return normalizeStoredProject({ ...project, folderId: null });
          }
          return project;
        }),
      }));
    };

    nullFolderMembership(localIds);

    if (!isPlannerApiEnabled()) return;

    try {
      await afterProjectWrites(localIds, async () => {
        for (const project of get().projects) {
          const previousFolderId = membershipBefore.get(project.id);
          const movedElsewhere =
            previousFolderId !== undefined && project.folderId !== null && project.folderId !== id;
          if (movedElsewhere) continue;
          if (project.folderId !== id && previousFolderId === undefined) continue;
          detachTokens.set(project.id, claimProjectFields(project.id, ['folderId']));
          rollbackTo.set(project.id, previousFolderId !== undefined ? previousFolderId : project.folderId);
        }
        nullFolderMembership(detachTokens.keys());
        const result = await deleteProjectFolderRequest(id);
        nullFolderMembership(result.detachedProjectIds);
      });
    } catch (error) {
      set((state) => ({
        projectFolders: state.projectFolders.some((folder) => folder.id === id)
          ? state.projectFolders
          : [...state.projectFolders, previousFolder],
        projects: state.projects.map((project) => {
          const token = detachTokens.get(project.id);
          if (token === undefined || !projectFieldOwned(project.id, 'folderId', token)) return project;
          const folderId = rollbackTo.get(project.id);
          return folderId === undefined ? project : normalizeStoredProject({ ...project, folderId });
        }),
      }));
      throw error;
    }
  },

  moveProjectToFolder: async (projectId, folderId) => {
    const project = get().projects.find((item) => item.id === projectId);
    if (!project) return;
    const nextFolderId = normalizeFolderId(folderId);
    if (sameFolder(project.folderId, nextFolderId)) return;
    await get().updateProject(projectId, { folderId: nextFolderId });
  },

  replaceProjectFolders: (folders) => set({ projectFolders: folders }),

  refreshProjectProgress: (projectId) => {
    refreshLocalProjectProgress(set, get, projectId);
  },

  addProjectNote: (projectId, content) => {
    const trimmed = content.trim();
    if (!trimmed) return;

    const tempId = `${Date.now()}-note`;
    const now = new Date().toISOString();
    const note: ProjectNote = {
      id: tempId,
      projectId,
      content: trimmed,
      createdAt: now,
      updatedAt: now,
    };
    set((state) => ({
      projectNotes: {
        ...state.projectNotes,
        [projectId]: [note, ...(state.projectNotes[projectId] ?? [])],
      },
    }));

    if (!isPlannerApiEnabled()) return;

    void createProjectNoteRequest(projectId, trimmed)
      .then((saved) => {
        set((state) => {
          const current = state.projectNotes[projectId] ?? [];
          const hadTemp = current.some((item) => item.id === tempId);
          const next = hadTemp
            ? current.map((item) => (item.id === tempId ? saved : item))
            : [saved, ...current.filter((item) => item.id !== saved.id)];
          return {
            projectNotes: { ...state.projectNotes, [projectId]: next },
          };
        });
      })
      .catch(() => undefined);
  },

  removeProjectNote: (projectId, noteId) => {
    const previous = get().projectNotes[projectId] ?? [];
    set((state) => ({
      projectNotes: {
        ...state.projectNotes,
        [projectId]: (state.projectNotes[projectId] ?? []).filter((n) => n.id !== noteId),
      },
    }));

    if (!isPlannerApiEnabled() || noteId.endsWith('-note')) return;

    void deleteProjectNoteRequest(projectId, noteId).catch(() => {
      set((state) => ({
        projectNotes: { ...state.projectNotes, [projectId]: previous },
      }));
    });
  },

  addTaskColumn: (title, kind = 'custom', dateFrom, dateTo, serverColumn) => {
    if (serverColumn) {
      const existing = get().taskColumns.find((column) => column.id === serverColumn.id);
      if (existing) return existing;
      set((state) => ({ taskColumns: [...state.taskColumns, serverColumn] }));
      return serverColumn;
    }

    if (isPlannerApiEnabled()) {
      return undefined;
    }

    const now = new Date().toISOString();
    if (!get().taskColumns.some((column) => column.legacyKey === 'backlog')) {
      const backlog: TaskColumn = {
        id: 'local-backlog',
        title: 'Backlog',
        kind: 'default',
        legacyKey: 'backlog',
        sortOrder: 0,
        isHidden: false,
        createdAt: now,
        updatedAt: now,
      };
      set((state) => ({ taskColumns: [backlog, ...state.taskColumns] }));
    }

    const column: TaskColumn = {
      id: `${Date.now()}-col`,
      title: title.trim(),
      kind,
      dateFrom,
      dateTo,
      sortOrder: get().taskColumns.length,
      isHidden: false,
      createdAt: now,
      updatedAt: now,
    };
    set((state) => ({ taskColumns: [...state.taskColumns, column] }));
    return column;
  },

  replaceTaskColumns: (columns, scope = 'active') => {
    set((state) => {
      if (scope === 'archived') {
        const active = state.taskColumns.filter((column) => !column.archivedAt);
        const activeIds = new Set(active.map((column) => column.id));
        const archived = columns.filter((column) => column.archivedAt && !activeIds.has(column.id));
        return { taskColumns: [...active, ...archived] };
      }

      const incomingIds = new Set(columns.map((column) => column.id));
      const archived = state.taskColumns.filter((column) => column.archivedAt && !incomingIds.has(column.id));
      return { taskColumns: [...columns, ...archived] };
    });
  },

  updateTaskColumn: async (id, updates) => {
    const previous = get().taskColumns.find((column) => column.id === id);
    if (!previous) return;

    const { archivedAt, dateFrom, dateTo, ...rest } = updates;
    const next: TaskColumn = { ...previous, ...rest, updatedAt: new Date().toISOString() };
    if (archivedAt === null) delete next.archivedAt;
    else if (typeof archivedAt === 'string') next.archivedAt = archivedAt;
    if (dateFrom === null) delete next.dateFrom;
    else if (typeof dateFrom === 'string') next.dateFrom = dateFrom;
    if (dateTo === null) delete next.dateTo;
    else if (typeof dateTo === 'string') next.dateTo = dateTo;

    set((state) => ({
      taskColumns: state.taskColumns.map((column) => (column.id === id ? next : column)),
    }));

    if (!isPlannerApiEnabled()) return;

    try {
      const saved = await updateTaskColumnRequest(id, updates);
      set((state) => ({
        taskColumns: state.taskColumns.map((column) => (column.id === id ? saved : column)),
      }));
    } catch (error) {
      set((state) => ({
        taskColumns: state.taskColumns.map((column) => (column.id === id ? previous : column)),
      }));
      throw error;
    }
  },

  reorderTaskColumns: (columnIds) => {
    set((state) => {
      const byId = new Map(state.taskColumns.map((c) => [c.id, c]));
      const reordered = columnIds
        .map((id, index) => {
          const col = byId.get(id);
          return col ? { ...col, sortOrder: index } : null;
        })
        .filter(Boolean) as TaskColumn[];
      const remaining = state.taskColumns
        .filter((c) => !columnIds.includes(c.id))
        .map((c, index) => ({ ...c, sortOrder: reordered.length + index }));
      return { taskColumns: [...reordered, ...remaining] };
    });
    if (isPlannerApiEnabled()) {
      void reorderTaskColumnsRequest(columnIds).catch(() => undefined);
    }
  },

  deleteTaskColumn: async (id, transferOrOptions) => {
    const options =
      typeof transferOrOptions === 'string'
        ? { transferToColumnId: transferOrOptions }
        : (transferOrOptions ?? {});
    const column = get().taskColumns.find((item) => item.id === id);
    if (!column) return;
    if (column.legacyKey === 'backlog') throw new Error('CANNOT_DELETE_BACKLOG');

    const backlog = get().taskColumns.find((item) => item.legacyKey === 'backlog' && !item.archivedAt);
    const targetId = options.deleteTasks ? undefined : (options.transferToColumnId ?? backlog?.id);
    const target = targetId
      ? get().taskColumns.find((item) => item.id === targetId && !item.archivedAt && item.id !== id)
      : undefined;
    if (!options.deleteTasks && !target) throw new Error('Target column not found');

    const snapshot = {
      taskColumns: get().taskColumns,
      tasks: get().tasks,
      goals: get().goals,
      dailyTasks: get().dailyTasks,
      projects: get().projects,
    };
    const removedTasks = get().tasks.filter((task) => task.columnId === id);
    const removedIds = new Set(removedTasks.map((task) => task.id));

    set((state) => {
      const tasks = options.deleteTasks
        ? state.tasks.filter((task) => task.columnId !== id)
        : state.tasks.map((task) =>
            task.columnId === id
              ? {
                  ...task,
                  columnId: target?.id,
                  ...(target?.legacyKey ? { type: target.legacyKey } : {}),
                }
              : task
          );
      const goals = state.goals.map((goal) => {
        const nextTasks = options.deleteTasks
          ? goal.tasks.filter((task) => !removedIds.has(task.id))
          : goal.tasks.map((task) =>
              task.columnId === id
                ? {
                    ...task,
                    columnId: target?.id,
                    ...(target?.legacyKey ? { type: target.legacyKey } : {}),
                  }
                : task
            );
        if (nextTasks === goal.tasks) return goal;
        const progress =
          nextTasks.length === 0
            ? 0
            : Math.round(
                nextTasks.reduce((total, task) => total + (task.completed ? 100 : 20), 0) / nextTasks.length
              );
        return { ...goal, tasks: nextTasks, progress };
      });
      const dailyTasks = { ...state.dailyTasks };
      if (options.deleteTasks) {
        for (const day of Object.keys(dailyTasks)) {
          dailyTasks[day] = (dailyTasks[day] ?? []).filter((taskId) => !removedIds.has(taskId));
        }
      }
      return {
        taskColumns: state.taskColumns.filter((item) => item.id !== id),
        tasks,
        goals,
        dailyTasks,
      };
    });

    if (options.deleteTasks) {
      const projectIds = new Set(
        removedTasks.map((task) => task.projectId).filter((projectId): projectId is string => Boolean(projectId))
      );
      for (const projectId of projectIds) get().refreshProjectProgress(projectId);
      get().recalculateRating(get().tasks);
    }

    if (!isPlannerApiEnabled()) return;

    try {
      await deleteTaskColumnRequest(id, {
        transferToColumnId: options.deleteTasks ? undefined : target?.id,
        deleteTasks: options.deleteTasks,
      });
    } catch (error) {
      set(snapshot);
      throw error;
    }
  },

  archiveTaskColumn: async (id) => {
    const column = get().taskColumns.find((item) => item.id === id);
    if (!column) return;
    if (column.legacyKey === 'backlog') throw new Error('CANNOT_ARCHIVE_BACKLOG');
    await get().updateTaskColumn(id, { archivedAt: new Date().toISOString() });
  },

  restoreTaskColumn: async (id) => {
    await get().updateTaskColumn(id, { archivedAt: null });
  },

  openProjectForm: (project, folderId = null) =>
    set({
      selectedProject: project ?? null,
      projectFormFolderId: project ? (project.folderId ?? null) : (folderId ?? null),
      isProjectFormOpen: true,
    }),

  closeProjectForm: () =>
    set({ selectedProject: null, projectFormFolderId: null, isProjectFormOpen: false }),
});