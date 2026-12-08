export class PlannerHttpError extends Error {
  readonly status: number;

  constructor(code: string, status: number) {
    super(code);
    this.name = 'PlannerHttpError';
    this.status = status;
  }
}

export function isPrismaErrorCode(error: unknown, code: string): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === code
  );
}
