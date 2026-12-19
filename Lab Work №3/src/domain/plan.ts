export class RuleError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
  ) {
    super(code);
  }
}
export function requireRule(
  condition: unknown,
  status: number,
  code: string,
): asserts condition {
  if (!condition) throw new RuleError(status, code);
}
export type Scope = { userId: string; workspaceId: string };
export type TaskPlan = {
  title: string;
  dueDate: string | null;
  assigneeId: string | null;
};
export type ProjectPlan = {
  clientId: string;
  title: string;
  dueDate: string;
  tasks: TaskPlan[];
};
function text(value: unknown): string {
  requireRule(
    typeof value === "string" &&
      value.trim().length > 0 &&
      value.trim().length <= 200,
    400,
    "INVALID_TEXT",
  );
  return value.trim();
}
function date(value: unknown): string {
  requireRule(
    typeof value === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(value) &&
      value >= "0001-01-01",
    400,
    "INVALID_DATE",
  );
  const parsed = new Date(value + "T00:00:00Z");
  requireRule(
    Number.isFinite(parsed.getTime()) &&
      parsed.toISOString().slice(0, 10) === value,
    400,
    "INVALID_DATE",
  );
  return value;
}
function object(value: unknown): Record<string, unknown> {
  requireRule(
    value && typeof value === "object" && !Array.isArray(value),
    400,
    "INVALID_OBJECT",
  );
  return value as Record<string, unknown>;
}
export function parsePlan(value: unknown): ProjectPlan {
  const p = object(value);
  const dueDate = date(p.dueDate);
  requireRule(
    Array.isArray(p.tasks) && p.tasks.length > 0 && p.tasks.length <= 50,
    400,
    "INVALID_TASKS",
  );
  const tasks = p.tasks.map((raw) => {
    const t = object(raw);
    const taskDate = t.dueDate == null ? null : date(t.dueDate);
    return {
      title: text(t.title),
      dueDate: taskDate,
      assigneeId: t.assigneeId == null ? null : text(t.assigneeId),
    };
  });
  return { clientId: text(p.clientId), title: text(p.title), dueDate, tasks };
}
export function parseRequest(value: unknown) {
  const r = object(value);
  requireRule(
    typeof r.prompt === "string" &&
      r.prompt.trim().length > 0 &&
      r.prompt.length <= 4000,
    400,
    "INVALID_PROMPT",
  );
  return { prompt: r.prompt.trim(), clientQuery: text(r.clientQuery) };
}
export function parseVersion(value: unknown): number {
  requireRule(
    Number.isSafeInteger(value) && Number(value) >= 1,
    400,
    "INVALID_VERSION",
  );
  return Number(value);
}
