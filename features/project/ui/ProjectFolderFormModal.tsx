'use client';

import { folderErrorMessage } from '@/features/project/lib/folder-error';
import { useStore } from '@/shared/store/store-config';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/shared/ui/dialog';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { toast } from 'react-toastify';

interface ProjectFolderFormModalProps {
  open: boolean;
  folderId?: string | null;
  initialTitle?: string;
  onOpenChange: (open: boolean) => void;
  onCreated?: (folderId: string) => void;
}

export function ProjectFolderFormModal({
  open,
  folderId,
  initialTitle = '',
  onOpenChange,
  onCreated,
}: ProjectFolderFormModalProps) {
  const t = useTranslations('projects');
  const tCommon = useTranslations('common');
  const addProjectFolder = useStore((state) => state.addProjectFolder);
  const updateProjectFolder = useStore((state) => state.updateProjectFolder);
  const [title, setTitle] = useState(initialTitle);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const editing = Boolean(folderId);

  useEffect(() => {
    if (!open) return;
    setTitle(initialTitle);
    setError(null);
    setPending(false);
  }, [open, initialTitle, folderId]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (pending) return;
    const trimmed = title.trim();
    if (!trimmed) {
      setError(t('folders.titleRequired'));
      return;
    }
    if (trimmed.length > 100) {
      setError(t('folders.titleTooLong'));
      return;
    }

    setPending(true);
    setError(null);
    try {
      if (folderId) {
        await updateProjectFolder(folderId, trimmed);
        toast.success(t('folders.renamed'));
      } else {
        const folder = await addProjectFolder(trimmed);
        toast.success(t('folders.created'));
        onCreated?.(folder.id);
      }
      onOpenChange(false);
    } catch (caught) {
      const message = folderErrorMessage(caught, t);
      setError(message);
      toast.error(message);
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
      {open ? (
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editing ? t('folders.renameFolder') : t('newFolder')}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <Label htmlFor="folder-title">{t('folders.folderName')}</Label>
              <Input
                id="folder-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder={t('folders.folderPlaceholder')}
                autoFocus
                maxLength={100}
                className="mt-2"
                aria-invalid={Boolean(error)}
              />
              {error ? <p className="mt-2 text-sm text-destructive">{error}</p> : null}
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
                {tCommon('cancel')}
              </Button>
              <Button type="submit" loading={pending}>
                {editing ? tCommon('save') : t('folders.createFolder')}
              </Button>
            </div>
          </form>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
