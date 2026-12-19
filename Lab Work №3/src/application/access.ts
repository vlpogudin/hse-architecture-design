import { ProjectPlan, requireRule, Scope } from "../domain/plan";
import { AccessReader } from "./ports";
export class AccessControl {
  constructor(private readonly reader: AccessReader) {}
  async requireCreate(scope: Scope): Promise<void> {
    const role = await this.reader.role(scope);
    requireRule(role === "OWNER" || role === "MANAGER", 403, "FORBIDDEN");
  }
  async requirePlanAccess(scope: Scope, plan: ProjectPlan): Promise<void> {
    requireRule(
      await this.reader.clientExists(scope.workspaceId, plan.clientId),
      400,
      "CLIENT_NOT_AVAILABLE",
    );
    const assignees = new Set(
      plan.tasks.flatMap((t) => (t.assigneeId === null ? [] : [t.assigneeId])),
    );
    for (const id of assignees) {
      requireRule(
        await this.reader.canAssign(scope.workspaceId, id),
        400,
        "ASSIGNEE_NOT_AVAILABLE",
      );
    }
  }
}
