import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { AiApplicationService } from "../application/ai-service";
import { OutboxPublisher } from "../application/outbox";
import { PipelineOrchestrator } from "../application/pipeline";
import { ModelGateway, ResultEvents } from "../application/ports";
import { Scope } from "../domain/plan";
import { createApi } from "../api/http";
import { FixtureModelGateway, ids } from "./fixture";
import { LocalEvents, LocalQueue } from "./local-queue";
import { SqlUnitOfWork } from "./sql-repository";
import { SqliteDatabase } from "./sqlite";
import { newId } from "./id";
export function createStand(
  model: ModelGateway = new FixtureModelGateway(),
  resultEvents?: ResultEvents,
) {
  const db = new SqliteDatabase();
  db.init();
  db.raw.exec(readFileSync("src/infrastructure/seed.sql", "utf8"));
  const uow = new SqlUnitOfWork(db);
  const service = new AiApplicationService(uow, newId);
  const queue = new LocalQueue();
  const events = new LocalEvents();
  const outbox = new OutboxPublisher(uow, queue);
  const worker = new PipelineOrchestrator(uow, model, resultEvents ?? events);
  const sessions = new Map<string, Scope>();
  function session(scope: Scope) {
    const id = randomBytes(24).toString("hex");
    sessions.set(id, scope);
    return id;
  }
  const token = session({ workspaceId: ids.workspace, userId: ids.manager });
  const server = createApi(service, async (id) => sessions.get(id) ?? null);
  return {
    db,
    uow,
    service,
    queue,
    events,
    outbox,
    worker,
    token,
    session,
    server,
    async runJobs() {
      await outbox.flush();
      await queue.drain(worker);
    },
  };
}
