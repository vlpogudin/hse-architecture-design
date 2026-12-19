import {
  parsePlan,
  parseRequest,
  parseVersion,
  requireRule,
  Scope,
} from "../domain/plan";
import { AccessControl } from "./access";
import { Draft, Unit, UnitOfWork } from "./ports";
import { CrmApplicationService } from "./projects";
export class AiApplicationService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly newId: () => string,
  ) {}
  private async owned(
    unit: Unit,
    scope: Scope,
    id: string,
    lock = false,
  ): Promise<Draft> {
    await new AccessControl(unit).requireCreate(scope);
    const draft = await unit.findDraft(id, lock);
    requireRule(
      draft &&
        draft.userId === scope.userId &&
        draft.workspaceId === scope.workspaceId,
      404,
      "DRAFT_NOT_FOUND",
    );
    return draft;
  }
  async request(scope: Scope, body: unknown) {
    const data = parseRequest(body);
    return this.uow.transaction(async (unit) => {
      await new AccessControl(unit).requireCreate(scope);
      const draft: Draft = {
        ...scope,
        ...data,
        id: this.newId(),
        status: "QUEUED",
        version: 1,
        plan: null,
        message: null,
      };
      await unit.insertDraft(draft);
      await unit.addJob(draft.id);
      return draft;
    });
  }
  get(scope: Scope, id: string) {
    return this.uow.transaction((unit) => this.owned(unit, scope, id));
  }
  async edit(scope: Scope, id: string, version: unknown, body: unknown) {
    const plan = parsePlan(body);
    const expected = parseVersion(version);
    return this.uow.transaction(async (unit) => {
      const draft = await this.owned(unit, scope, id, true);
      requireRule(
        draft.status === "READY" && draft.version === expected,
        409,
        "STALE_OR_NOT_READY",
      );
      await new AccessControl(unit).requirePlanAccess(scope, plan);
      const next = { ...draft, plan, version: draft.version + 1 };
      await unit.saveDraft(next);
      return next;
    });
  }
  async reject(scope: Scope, id: string, version: unknown) {
    const expected = parseVersion(version);
    return this.uow.transaction(async (unit) => {
      const draft = await this.owned(unit, scope, id, true);
      requireRule(
        draft.version === expected &&
          (draft.status === "READY" ||
            draft.status === "CLARIFICATION_REQUIRED"),
        409,
        "STALE_OR_NOT_READY",
      );
      await unit.saveDraft({
        ...draft,
        status: "REJECTED",
        version: draft.version + 1,
      });
      return { status: "REJECTED" };
    });
  }
  async confirm(scope: Scope, id: string, version: unknown) {
    const expected = parseVersion(version);
    return this.uow.transaction(async (unit) => {
      const draft = await this.owned(unit, scope, id, true);
      if (draft.status === "CONFIRMED") {
        const existing = await unit.findProject(scope.workspaceId, id);
        requireRule(existing, 500, "INCONSISTENT_CONFIRMATION");
        requireRule(draft.version === expected + 1, 409, "STALE_VERSION");
        return existing;
      }
      requireRule(
        draft.status === "READY" && draft.version === expected,
        409,
        "STALE_OR_NOT_READY",
      );
      const plan = parsePlan(draft.plan);
      await new AccessControl(unit).requirePlanAccess(scope, plan);
      const project = await new CrmApplicationService(
        unit,
        this.newId,
      ).createProject(scope, id, plan);
      await unit.saveDraft({
        ...draft,
        status: "CONFIRMED",
        version: draft.version + 1,
      });
      return project;
    });
  }
}
