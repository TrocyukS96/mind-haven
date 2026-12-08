'use client';

import type { ProjectFolder, ProjectStatus } from '@/entities/project/model/types';
import { isAuthenticatedUser } from '@/entities/user';
import { folderErrorMessage } from '@/features/project/lib/folder-error';
import { readExpandedFolderIds, writeExpandedFolderIds } from '@/features/project/lib/folder-expanded';
import { parseProjectDragId, resolveProjectDrop } from '@/features/project/lib/project-dnd';
import { ProjectFolderFormModal } from '@/features/project/ui/ProjectFolderFormModal';
import { useAccess } from '@/features/access';
import { buildProjectFolderView } from '@/shared/lib/planner/project-folder-view';
import { useStore } from '@/shared/store/store-config';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/shared/ui/alert-dialog';
import { Button } from '@/shared/ui/button';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCenter,
  pointerWithin,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
} from '@dnd-kit/core';
import { FolderKanban, FolderPlus, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import { LooseProjectsSection, ProjectFolderBlock } from './project-folder-block';
import { ProjectCard, ProjectDragPreview } from './project-card';

const STATUS_FILTERS: Array<ProjectStatus | 'all'> = ['all', 'active', 'paused', 'completed', 'archived'];

const collisionDetection: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length > 0 ? hits : closestCenter(args);
};

export function ProjectsPage() {
  const t = useTranslations('projects');
  const tCommon = useTranslations('common');
  const { profile } = useAccess();
  const userId = isAuthenticatedUser(profile) ? profile.id : 'guest';
  const projects = useStore((state) => state.projects);
  const projectFolders = useStore((state) => state.projectFolders);
  const goals = useStore((state) => state.goals);
  const openProjectForm = useStore((state) => state.openProjectForm);
  const moveProjectToFolder = useStore((state) => state.moveProjectToFolder);
  const deleteProjectFolder = useStore((state) => state.deleteProjectFolder);
  const [status, setStatus] = useState<ProjectStatus | 'all'>('all');
  const [search, setSearch] = useState('');
  const [expandedIds, setExpandedIds] = useState<string[]>([]);
  const [folderModal, setFolderModal] = useState<{ id?: string; title: string } | null>(null);
  const [folderToDelete, setFolderToDelete] = useState<ProjectFolder | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));

  useEffect(() => {
    const stored = readExpandedFolderIds(window.localStorage, userId);
    const requested = new URLSearchParams(window.location.search).get('folder');
    const next = requested && !stored.includes(requested) ? [...stored, requested] : stored;
    setExpandedIds(next);
    if (requested && !stored.includes(requested)) {
      writeExpandedFolderIds(window.localStorage, userId, next);
    }
  }, [userId]);

  const filtering = status !== 'all' || search.trim().length > 0;
  const view = useMemo(
    () => buildProjectFolderView({ folders: projectFolders, projects, status, search }),
    [projectFolders, projects, status, search]
  );
  const goalTitle = (goalId?: string) => goals.find((goal) => goal.id === goalId)?.title;
  const activeProject = projects.find((project) => project.id === activeProjectId) ?? null;
  const showEmpty = projects.length === 0 && projectFolders.length === 0;
  const showNoResults = !showEmpty && view.folders.length === 0 && view.looseProjects.length === 0 && (view.flat || filtering);
  const showLoose = !view.flat && (!filtering || view.looseProjects.length > 0);

  const persistExpanded = (ids: string[]) => {
    setExpandedIds(ids);
    writeExpandedFolderIds(window.localStorage, userId, ids);
  };

  const toggleFolder = (folderId: string) => {
    persistExpanded(
      expandedIds.includes(folderId) ? expandedIds.filter((id) => id !== folderId) : [...expandedIds, folderId]
    );
  };

  const expandFolder = (folderId: string) => {
    if (expandedIds.includes(folderId)) return;
    persistExpanded([...expandedIds, folderId]);
  };

  const isExpanded = (folderId: string) =>
    search.trim() ? view.folders.some((group) => group.folder.id === folderId) : expandedIds.includes(folderId);

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveProjectId(null);
    const projectId = parseProjectDragId(String(event.active.id));
    const project = projectId ? projects.find((item) => item.id === projectId) : undefined;
    const resolved = resolveProjectDrop({
      activeId: event.active.id,
      overId: event.over?.id,
      currentFolderId: project?.folderId,
    });
    if (!resolved) return;
    void moveProjectToFolder(resolved.projectId, resolved.folderId)
      .then(() => toast.success(t('folders.moved')))
      .catch((error) => toast.error(folderErrorMessage(error, t)));
  };

  const confirmDelete = async (event: React.MouseEvent) => {
    event.preventDefault();
    if (!folderToDelete || deleting) return;
    setDeleting(true);
    try {
      await deleteProjectFolder(folderToDelete.id);
      toast.success(t('folders.deleted'));
      setFolderToDelete(null);
    } catch (error) {
      toast.error(folderErrorMessage(error, t));
    } finally {
      setDeleting(false);
    }
  };

  const deleteCount = folderToDelete ? projects.filter((project) => project.folderId === folderToDelete.id).length : 0;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collisionDetection}
      onDragStart={(event) => {
        const projectId = parseProjectDragId(String(event.active.id));
        setActiveProjectId(projectId);
      }}
      onDragCancel={() => setActiveProjectId(null)}
      onDragEnd={handleDragEnd}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-3xl font-bold tracking-tight">{t('title')}</h1>
            <p className="text-sm text-muted-foreground">{t('subtitle')}</p>
          </div>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <Button type="button" size="lg" variant="outline" className="flex-1 sm:flex-none" onClick={() => setFolderModal({ title: '' })}>
              <FolderPlus className="h-5 w-5" />
              {t('newFolder')}
            </Button>
            <Button type="button" size="lg" className="flex-1 sm:flex-none" onClick={() => openProjectForm()}>
              <Plus className="h-5 w-5" />
              {t('newProject')}
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <input
            className="h-10 w-full max-w-sm rounded-xl border bg-background px-3 text-sm"
            placeholder={t('searchPlaceholder')}
            aria-label={t('searchPlaceholder')}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          {STATUS_FILTERS.map((item) => (
            <Button
              key={item}
              type="button"
              size="sm"
              variant={status === item ? 'default' : 'outline'}
              onClick={() => setStatus(item)}
            >
              {t(`status.${item}`)}
            </Button>
          ))}
        </div>

        {showEmpty ? (
          <div className="rounded-2xl border border-dashed p-12 text-center">
            <FolderKanban className="mx-auto mb-3 h-10 w-10 text-muted-foreground" />
            <p className="font-medium">{t('emptyTitle')}</p>
            <p className="text-sm text-muted-foreground">{t('emptyDescription')}</p>
          </div>
        ) : null}

        {showNoResults ? (
          <div className="rounded-2xl border border-dashed p-12 text-center">
            <FolderKanban className="mx-auto mb-3 h-10 w-10 text-muted-foreground" />
            <p className="font-medium">{t('noResultsTitle')}</p>
            <p className="text-sm text-muted-foreground">{t('noResultsDescription')}</p>
          </div>
        ) : null}

        {view.flat && !showEmpty && !showNoResults ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {view.looseProjects.map((project) => (
              <ProjectCard
                key={project.id}
                project={project}
                goalTitle={goalTitle(project.goalId)}
                folders={projectFolders}
                draggable={false}
                onMove={moveProjectToFolder}
              />
            ))}
          </div>
        ) : null}

        {!view.flat && !showNoResults ? (
          <div className="space-y-4">
            {view.folders.map((group) => (
              <ProjectFolderBlock
                key={group.folder.id}
                group={group}
                expanded={isExpanded(group.folder.id)}
                filtering={filtering}
                onToggle={() => {
                  if (search.trim()) return;
                  toggleFolder(group.folder.id);
                }}
                onCreateProject={() => openProjectForm(undefined, group.folder.id)}
                onRename={() => setFolderModal({ id: group.folder.id, title: group.folder.title })}
                onDelete={() => setFolderToDelete(group.folder)}
              >
                {group.projects.map((project) => (
                  <ProjectCard
                    key={project.id}
                    project={project}
                    goalTitle={goalTitle(project.goalId)}
                    folders={projectFolders}
                    draggable
                    onMove={moveProjectToFolder}
                  />
                ))}
              </ProjectFolderBlock>
            ))}
            {showLoose ? (
              <LooseProjectsSection filtering={filtering} empty={view.looseProjects.length === 0}>
                {view.looseProjects.map((project) => (
                  <ProjectCard
                    key={project.id}
                    project={project}
                    goalTitle={goalTitle(project.goalId)}
                    folders={projectFolders}
                    draggable
                    onMove={moveProjectToFolder}
                  />
                ))}
              </LooseProjectsSection>
            ) : null}
          </div>
        ) : null}
      </div>

      <DragOverlay dropAnimation={null}>
        {activeProject ? <ProjectDragPreview title={activeProject.title} /> : null}
      </DragOverlay>

      <ProjectFolderFormModal
        open={folderModal !== null}
        folderId={folderModal?.id}
        initialTitle={folderModal?.title ?? ''}
        onOpenChange={(open) => {
          if (!open) setFolderModal(null);
        }}
        onCreated={expandFolder}
      />

      <AlertDialog open={folderToDelete !== null} onOpenChange={(open) => !deleting && !open && setFolderToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{folderToDelete ? t('folders.deleteTitle', { title: folderToDelete.title }) : ''}</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteCount > 0 ? t('folders.deleteWithProjects', { count: deleteCount }) : t('folders.deleteEmpty')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>{tCommon('cancel')}</AlertDialogCancel>
            <AlertDialogAction loading={deleting} onClick={confirmDelete}>
              {t('folders.deleteAction')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DndContext>
  );
}
