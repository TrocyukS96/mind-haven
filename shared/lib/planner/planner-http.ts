import { auth } from '@/shared/lib/auth/auth';
import { isPrismaErrorCode, PlannerHttpError } from '@/shared/lib/planner/planner-error';
import { NextResponse } from 'next/server';

export async function requirePlannerUser(): Promise<string | null> {
  const session = await auth();
  return session?.user?.id ?? null;
}

export function plannerError(error: unknown, fallback: string) {
  if (error instanceof PlannerHttpError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }

  if (isPrismaErrorCode(error, 'P2002')) {
    return NextResponse.json({ error: fallback }, { status: 409 });
  }

  if (typeof error === 'object' && error !== null && 'code' in error && typeof (error as { code?: unknown }).code === 'string') {
    return NextResponse.json({ error: fallback }, { status: 500 });
  }

  const message = error instanceof Error ? error.message : fallback;
  const status = message.endsWith('not found') ? 404 : message.includes('invalid') ? 400 : 500;
  return NextResponse.json({ error: message }, { status });
}

export async function readJsonObject(request: Request): Promise<Record<string, unknown>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new PlannerHttpError('INVALID_JSON', 400);
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new PlannerHttpError('INVALID_INPUT', 400);
  }

  return body as Record<string, unknown>;
}
