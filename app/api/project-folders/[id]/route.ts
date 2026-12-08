import { plannerError, readJsonObject, requirePlannerUser } from '@/shared/lib/planner/planner-http';
import { deleteProjectFolder, updateProjectFolder } from '@/shared/lib/planner/project-folder-service';
import { NextResponse } from 'next/server';

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const userId = await requirePlannerUser();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;

  try {
    const body = await readJsonObject(request);
    const folder = await updateProjectFolder(userId, id, { title: body.title });
    return NextResponse.json({ folder });
  } catch (error) {
    return plannerError(error, 'Failed to update folder');
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const userId = await requirePlannerUser();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;

  try {
    const result = await deleteProjectFolder(userId, id);
    return NextResponse.json({ ok: true as const, ...result });
  } catch (error) {
    return plannerError(error, 'Failed to delete folder');
  }
}
