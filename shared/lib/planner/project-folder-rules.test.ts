import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  detachForeignProjectFolders,
  normalizeFolderId,
  normalizeStoredProject,
  preserveChangedFolderMembership,
  readCreateFolderId,
  readFolderPatch,
  readFolderTitle,
  sameFolder,
} from '@/shared/lib/planner/project-folder-rules';

describe('folder titles', () => {
  it('trims a title and builds a case-insensitive key', () => {
    expect(readFolderTitle('  PacificVido  ')).toEqual({
      ok: true,
      title: 'PacificVido',
      titleKey: 'pacificvido',
    });
  });

  it('rejects empty titles and whitespace', () => {
    expect(readFolderTitle('')).toMatchObject({ ok: false, code: 'FOLDER_TITLE_REQUIRED' });
    expect(readFolderTitle('   ')).toMatchObject({ ok: false, code: 'FOLDER_TITLE_REQUIRED' });
  });

  it('rejects titles longer than 100 characters and non-strings', () => {
    expect(readFolderTitle('a'.repeat(101))).toMatchObject({ ok: false, code: 'FOLDER_TITLE_TOO_LONG' });
    expect(readFolderTitle('a'.repeat(100))).toMatchObject({ ok: true, title: 'a'.repeat(100) });
    expect(readFolderTitle(12)).toMatchObject({ ok: false, code: 'INVALID_INPUT' });
  });
});

describe('folder assignment', () => {
  it('leaves membership unchanged when folderId is omitted', () => {
    expect(readFolderPatch(false, undefined)).toEqual({ type: 'omit' });
    expect(readFolderPatch(false, 'folder-1')).toEqual({ type: 'omit' });
  });

  it('extracts a project when folderId is null', () => {
    expect(readFolderPatch(true, null)).toEqual({ type: 'set', folderId: null });
  });

  it('rejects sentinel strings instead of storing them', () => {
    for (const value of ['null', 'undefined', 'none', ' NULL ']) {
      expect(readFolderPatch(true, value)).toEqual({ type: 'invalid' });
      expect(normalizeFolderId(value)).toBeNull();
    }
  });

  it('accepts a folder id and treats a missing create value as no folder', () => {
    expect(readFolderPatch(true, 'folder-1')).toEqual({ type: 'set', folderId: 'folder-1' });
    expect(readCreateFolderId(undefined)).toEqual({ type: 'set', folderId: null });
    expect(readCreateFolderId(null)).toEqual({ type: 'set', folderId: null });
  });

  it('does not request a move into the current folder', () => {
    expect(sameFolder(null, null)).toBe(true);
    expect(sameFolder('folder-1', 'folder-1')).toBe(true);
    expect(sameFolder(undefined, null)).toBe(true);
    expect(sameFolder('folder-1', 'folder-2')).toBe(false);
    expect(sameFolder('folder-1', null)).toBe(false);
  });
});

describe('project folder migration', () => {
  it('adds a nullable folder link and does not cascade project deletes', () => {
    const sql = readFileSync('prisma/migrations/20261208120000_project_folders/migration.sql', 'utf8');
    expect(sql).toContain('ADD COLUMN "folderId" TEXT');
    expect(sql).toContain('ON DELETE SET NULL');
    expect(sql).not.toContain('DROP TABLE "Project"');
    expect(sql).toContain('CREATE UNIQUE INDEX "ProjectFolder_userId_titleKey_key"');
  });
});

describe('stored project folders', () => {
  it('restores records that have no folderId', () => {
    const stored = { id: 'project-1' };
    expect(normalizeStoredProject(stored).folderId).toBeNull();
    expect(normalizeFolderId(undefined)).toBeNull();
  });

  it('does not carry folders from another user', () => {
    const foreignProjects = [{ id: 'project-1', folderId: 'folder-a' }];
    const isolated = detachForeignProjectFolders({
      ownerId: 'user-a',
      userId: 'user-b',
      folders: [{ id: 'folder-a', title: 'PacificVido', createdAt: '', updatedAt: '' }],
      projects: foreignProjects,
    });

    expect(isolated.changed).toBe(true);
    expect(isolated.folders).toEqual([]);
    expect(isolated.projects[0]?.folderId).toBeNull();
    expect(isolated.ownerId).toBe('user-b');
  });

  it('keeps the same user folders', () => {
    const folder = { id: 'folder-a', title: 'PacificVido', createdAt: '', updatedAt: '' };
    const ownProjects = [{ id: 'project-1', folderId: 'folder-a' }];
    const isolated = detachForeignProjectFolders({
      ownerId: 'user-a',
      userId: 'user-a',
      folders: [folder],
      projects: ownProjects,
    });

    expect(isolated.changed).toBe(false);
    expect(isolated.folders).toEqual([folder]);
    expect(isolated.projects[0]?.folderId).toBe('folder-a');
  });

  it('keeps a folder change made while planner sync was in flight', () => {
    const started = new Map<string, string | null>([['project-1', null]]);
    const merged = preserveChangedFolderMembership(
      [{ id: 'project-1', title: 'Backend', folderId: null }],
      [{ id: 'project-1', folderId: 'folder-b' }],
      started
    );
    expect(merged[0]?.folderId).toBe('folder-b');
  });

  it('accepts the server membership when the folder did not change during sync', () => {
    const started = new Map<string, string | null>([['project-1', 'folder-a']]);
    const merged = preserveChangedFolderMembership(
      [{ id: 'project-1', folderId: 'folder-a' }],
      [{ id: 'project-1', folderId: 'folder-a' }],
      started
    );
    expect(merged[0]?.folderId).toBe('folder-a');
  });
});
