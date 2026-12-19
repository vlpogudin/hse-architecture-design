import { parsePlan, RuleError } from "../domain/plan";
import { AccessControl } from "./access";
import { Draft, ModelGateway, ResultEvents, UnitOfWork } from "./ports";
export class PipelineOrchestrator {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly model: ModelGateway,
    private readonly events: ResultEvents,
  ) {}
  async process(id: string): Promise<void> {
    const input = await this.uow
      .transaction(async (unit) => {
        const draft = await unit.findDraft(id);
        if (!draft || draft.status !== "QUEUED") return null;
        await new AccessControl(unit).requireCreate(draft);
        return {
          draft,
          clients: await unit.findClients(draft.workspaceId, draft.clientQuery),
        };
      })
      .catch(async (error) => {
        if (error instanceof RuleError && error.status === 403) {
          await this.finish(id, "FAILED", null, "FORBIDDEN");
          return null;
        }
        throw error;
      });
    if (!input) return;
    if (input.clients.length !== 1) {
      await this.finish(
        id,
        "CLARIFICATION_REQUIRED",
        null,
        input.clients.length
          ? "Уточните клиента: найдено несколько карточек"
          : "Уточните клиента: карточка не найдена",
      );
      return;
    }
    let plan;
    try {
      const raw = await this.model.propose({
        prompt: input.draft.prompt,
        client: input.clients[0],
      });
      if (raw === null) {
        await this.finish(
          id,
          "CLARIFICATION_REQUIRED",
          null,
          "Уточните описание работ и сроки",
        );
        return;
      }
      plan = parsePlan({ ...(raw as object), clientId: input.clients[0].id });
    } catch (error) {
      if (!(error instanceof RuleError)) throw error;
      await this.finish(
        id,
        "CLARIFICATION_REQUIRED",
        null,
        "Некорректный план, уточните запрос",
      );
      return;
    }
    await this.finish(id, "READY", plan, null);
  }
  async fail(id: string): Promise<void> {
    await this.finish(id, "FAILED", null, "Не удалось обработать запрос");
  }
  private async finish(
    id: string,
    status: Draft["status"],
    plan: Draft["plan"],
    message: string | null,
  ) {
    const changed = await this.uow.transaction(async (unit) => {
      const draft = await unit.findDraft(id, true);
      if (!draft || draft.status !== "QUEUED") return false;
      try {
        await new AccessControl(unit).requireCreate(draft);
        if (plan) await new AccessControl(unit).requirePlanAccess(draft, plan);
      } catch (error) {
        if (!(error instanceof RuleError)) throw error;
        status = "FAILED";
        plan = null;
        message = error.code;
      }
      await unit.saveDraft({
        ...draft,
        status,
        plan,
        message,
        version: draft.version + 1,
      });
      return true;
    });
    if (changed) await this.events.changed(id).catch(() => undefined);
  }
}
