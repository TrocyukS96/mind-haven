import type { TaskPriority } from '@/entities/task/model/types';

export type ProjectStatus = 'active' | 'paused' | 'completed' | 'archived';

export interface ProjectFolder {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface Project {
  id: string;
  title: string;
  description: string;
  status: ProjectStatus;
  priority: TaskPriority;
  startDate?: string;
  plannedEnd?: string;
  color?: string;
  icon?: string;
  goalId?: string;
  folderId: string | null;
  nextAction: string;
  progress: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectCreateInput {
  title: string;
  description?: string;
  priority?: TaskPriority;
  goalId?: string;
  startDate?: string;
  plannedEnd?: string;
  color?: string;
  icon?: string;
  nextAction?: string;
  folderId?: string | null;
}

export interface ProjectPatch {
  title?: string;
  description?: string;
  status?: ProjectStatus;
  priority?: TaskPriority;
  startDate?: string | null;
  plannedEnd?: string | null;
  color?: string | null;
  icon?: string | null;
  goalId?: string | null;
  nextAction?: string;
  folderId?: string | null;
}

export interface ProjectNote {
  id: string;
  projectId: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export type ProjectDeleteMode = 'detach' | 'unlink';