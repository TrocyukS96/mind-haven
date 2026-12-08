'use client';

import type { ProjectFolder } from '@/entities/project/model/types';
import type { FolderProjectGroup } from '@/shared/lib/planner/project-folder-view';
import { folderDropId, looseDropId } from '@/features/project/lib/project-dnd';
import { cn } from '@/shared/lib/utils';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu';
import { useDroppable } from '@dnd-kit/core';
import { ChevronDown, ChevronRight, Folder, FolderOpen, MoreHorizontal } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

interface ProjectFolderBlockProps {
  group: FolderProjectGroup;
  expanded: boolean;
  filtering: boolean;
  onToggle: () => void;
  onCreateProject: () => void;
  onRename: () => void;
  onDelete: () => void;
  children: ReactNode;
}

export function ProjectFolderBlock({
  group,
  expanded,
  filtering,
  onToggle,
  onCreateProject,
  onRename,
  onDelete,
  children,
}: ProjectFolderBlockProps) {
  const t = useTranslations('projects');
  const { setNodeRef, isOver } = useDroppable({ id: folderDropId(group.folder.id) });
  const visibleDiffers = filtering && group.projects.length !== group.totalCount;

  return (
    <section
      ref={setNodeRef}
      data-folder-id={group.folder.id}
      data-drop-target={isOver ? 'true' : 'false'}
      className={cn(
        'rounded-2xl border bg-card/60',
        isOver && 'border-dashed outline outline-2 outline-offset-2 outline-primary'
      )}
      aria-label={group.folder.title}
    >
      <div className="flex items-center gap-1 px-2 py-2 sm:px-3">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-2 rounded-xl px-2 py-1.5 text-left hover:bg-accent/60"
          aria-expanded={expanded}
          onClick={onToggle}
        >
          {expanded ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
          {expanded ? (
            <FolderOpen className="h-4 w-4 shrink-0 text-muted-foreground" />
          ) : (
            <Folder className="h-4 w-4 shrink-0 text-muted-foreground" />
          )}
          <span className="min-w-0 truncate font-medium" title={group.folder.title}>
            {group.folder.title}
          </span>
          <span className="shrink-0 text-xs text-muted-foreground">{t('folders.projectCount', { count: group.totalCount })}</span>
          {visibleDiffers ? (
            <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">
              {t('folders.visibleCount', { visible: group.projects.length, count: group.totalCount })}
            </span>
          ) : null}
          <FolderProgress progress={group.stats.progress} archivedOnly={group.stats.archivedOnly} />
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-foreground"
              aria-label={t('folders.menu')}
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={onCreateProject}>{t('folders.createProject')}</DropdownMenuItem>
            <DropdownMenuItem onSelect={onRename}>{t('folders.rename')}</DropdownMenuItem>
            <DropdownMenuItem onSelect={onDelete}>{t('folders.delete')}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {isOver ? <p className="px-5 pb-2 text-xs text-foreground">{t('folders.dropHint')}</p> : null}
      {expanded ? (
        <div className="px-3 pb-3 sm:px-4">
          {group.projects.length === 0 ? (
            <p className="rounded-xl border border-dashed px-3 py-4 text-sm text-muted-foreground">{t('folders.emptyFolder')}</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{children}</div>
          )}
        </div>
      ) : null}
    </section>
  );
}

export function LooseProjectsSection({
  filtering,
  empty,
  children,
}: {
  filtering: boolean;
  empty: boolean;
  children: ReactNode;
}) {
  const t = useTranslations('projects');
  const { setNodeRef, isOver } = useDroppable({ id: looseDropId() });

  return (
    <section
      ref={setNodeRef}
      data-drop-target={isOver ? 'true' : 'false'}
      className={cn('space-y-3', isOver && 'rounded-2xl border border-dashed p-3 outline outline-2 outline-offset-2 outline-primary')}
      aria-label={t('folders.looseTitle')}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-medium text-muted-foreground">{t('folders.looseTitle')}</h2>
        {isOver ? <span className="text-xs text-foreground">{t('folders.dropHint')}</span> : null}
      </div>
      {empty && !filtering ? (
        <p className="rounded-xl border border-dashed px-3 py-4 text-sm text-muted-foreground">{t('folders.looseEmpty')}</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
      )}
    </section>
  );
}

function FolderProgress({ progress, archivedOnly }: { progress: number; archivedOnly: boolean }) {
  const t = useTranslations('projects');
  return (
    <span className="ml-auto flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
      <span className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-muted sm:block" aria-hidden>
        <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.min(100, Math.max(0, progress))}%` }} />
      </span>
      <span className="tabular-nums">{progress}%</span>
      {archivedOnly ? <span className="sr-only">{t('folders.archivedOnly')}</span> : null}
      {archivedOnly ? <span className="hidden text-[11px] lg:inline">{t('folders.archivedOnly')}</span> : null}
    </span>
  );
}

export type { ProjectFolder };
