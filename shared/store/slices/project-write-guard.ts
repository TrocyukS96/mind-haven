const fieldOwners = new Map<string, Map<string, number>>();
const writeTails = new Map<string, Promise<void>>();
let nextToken = 1;

export function resetProjectWriteGuard(): void {
  fieldOwners.clear();
  writeTails.clear();
  nextToken = 1;
}

export function claimProjectFields(projectId: string, fields: readonly string[]): number {
  const token = nextToken;
  nextToken += 1;
  let owned = fieldOwners.get(projectId);
  if (!owned) {
    owned = new Map();
    fieldOwners.set(projectId, owned);
  }
  for (const field of fields) owned.set(field, token);
  return token;
}

export function projectFieldOwned(projectId: string, field: string, token: number): boolean {
  return fieldOwners.get(projectId)?.get(field) === token;
}

function settle(promise: Promise<void>): Promise<void> {
  return promise.then(
    () => undefined,
    () => undefined
  );
}

export function enqueueProjectWrite(projectId: string, task: () => Promise<void>): Promise<void> {
  const previous = writeTails.get(projectId) ?? Promise.resolve();
  const run = previous.then(task, task);
  writeTails.set(projectId, settle(run));
  return run;
}

export async function afterProjectWrites(projectIds: readonly string[], task: () => Promise<void>): Promise<void> {
  const unique = [...new Set(projectIds)];
  if (unique.length === 0) {
    await task();
    return;
  }

  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const pending = unique.map((projectId) => {
    const previous = writeTails.get(projectId) ?? Promise.resolve();
    writeTails.set(projectId, settle(previous.then(() => gate, () => gate)));
    return previous;
  });

  try {
    await Promise.all(pending);
    await task();
  } finally {
    release();
  }
}
