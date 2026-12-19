import { ProjectPlan, Scope } from "../domain/plan";
import { ProjectStore } from "./ports";
export class CrmApplicationService {
  constructor(
    private readonly store: ProjectStore,
    private readonly newId: () => string,
  ) {}
  createProject(scope: Scope, draftId: string, plan: ProjectPlan) {
    return this.store.insertProject(scope, draftId, this.newId(), plan);
  }
}
