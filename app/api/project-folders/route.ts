import { plannerError, readJsonObject, requirePlannerUser } from '@/shared/lib/planner/planner-http';
import { createProjectFolder, listProjectFolders } from '@/shared/lib/planner/project-folder-service';
import { NextResponse } from 'next/server';

export async function GET() {
  const userId = await requirePlannerUser();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const folders = await listProjectFolders(userId);
    return NextResponse.json({ folders });
  } catch (error) {
    return plannerError(error, 'Failed to load folders');
  }
}

export async function POST(request: Request) {
  const userId = await requirePlannerUser();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await readJsonObject(request);
    const folder = await createProjectFolder(userId, { title: body.title });
    return NextResponse.json({ folder }, { status: 201 });
  } catch (error) {
    return plannerError(error, 'Failed to create folder');
  }
}
