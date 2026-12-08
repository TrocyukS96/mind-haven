'use client';

import type { Project, ProjectFolder } from '@/entities/project/model/types';
import { folderErrorMessage } from '@/features/project/lib/folder-error';
import { projectDragId } from '@/features/project/lib/project-dnd';
import { Link } from '@/i18n/routing';
import { cn } from '@/shared/lib/utils';
import { Badge } from '@/shared/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu';
import { useDraggable } from '@dnd-kit/core';
import { GripVertical, MoreHorizontal } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'react-toastify';

interface ProjectCardProps {
  project: Project;
  goalTitle?: string;
  folders: ProjectFolder[];
  draggable: boolean;
  onMove: (projectId: string, folderId: string | null) => Promise<void>;
}

export function ProjectCard({ project, goalTitle, folders, draggable, onMove }: ProjectCardProps) {
  const t = useTranslations('projects');
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: projectDragId(project.id),
    disabled: !draggable,
  });
  const sortedFolders = [...folders].sort((left, right) =>
    left.title.localeCompare(right.title, undefined, { sensitivity: 'base' })
  );

  const moveTo = (value: string) => {
    const folderId = value === 'none' ? null : value;
    if ((project.folderId ?? null) === folderId) return;
    void onMove(project.id, folderId)
      .then(() => toast.success(t('folders.moved')))
      .catch((error) => toast.error(folderErrorMessage(error, t)));
  };

  return (
    <article
      ref={setNodeRef}
      data-project-id={project.id}
      className={cn(
        'rounded-2xl border bg-card p-5 shadow-sm transition hover:border-primary/40 hover:shadow-md',
        isDragging && 'opacity-40'
      )}
    >
      <div className="mb-3 flex items-start gap-2">
        {draggable ? (
          <button
            type="button"
            className="mt-0.5 touch-none rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
            aria-label={t('folders.dragHandle')}
            {...listeners}
            {...attributes}
          >
            <GripVertical className="h-4 w-4" />
          </button>
        ) : null}
        <Link href={`/projects/${project.id}`} className="group min-w-0 flex-1">
          <h2 className="line-clamp-2 text-lg font-semibold group-hover:text-primary">{project.title}</h2>
        </Link>
        <Badge variant="secondary" className="shrink-0">
          {t(`status.${project.status}`)}
        </Badge>
        {draggable ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                aria-label={t('actions.move')}
                onClick={(event) => event.stopPropagation()}
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>{t('actions.move')}</DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  <DropdownMenuRadioGroup value={project.folderId ?? 'none'} onValueChange={moveTo}>
                    <DropdownMenuRadioItem value="none">{t('fields.noFolder')}</DropdownMenuRadioItem>
                    {sortedFolders.map((folder) => (
                      <DropdownMenuRadioItem key={folder.id} value={folder.id}>
                        {folder.title}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
      <Link href={`/projects/${project.id}`} className="block space-y-2">
        {project.description ? (
          <p className="line-clamp-2 text-sm text-muted-foreground">{project.description}</p>
        ) : null}
        <div className="h-2 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary transition-all"
            style={{ width: `${Math.min(100, Math.max(0, project.progress))}%` }}
          />
        </div>
        <LabelRow label={t('progress')} value={`${project.progress}%`} />
        {goalTitle ? <LabelRow label={t('goal')} value={goalTitle} /> : null}
        {project.nextAction ? <LabelRow label={t('nextAction')} value={project.nextAction} /> : null}
      </Link>
    </article>
  );
}

function LabelRow({ label, value }: { label: string; value: string }) {
  return (
    <p className="text-xs text-muted-foreground">
      <span className="font-medium text-foreground">{label}: </span>
      <span className="line-clamp-1">{value}</span>
    </p>
  );
}

export function ProjectDragPreview({ title }: { title: string }) {
  return (
    <div className="max-w-xs rounded-xl border bg-card px-4 py-3 text-sm font-medium shadow-lg">{title}</div>
  );
}
