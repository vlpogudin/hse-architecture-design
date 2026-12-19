import { ProjectPlan, Scope } from "../domain/plan";
export type Status =
  | "QUEUED"
  | "READY"
  | "CLARIFICATION_REQUIRED"
  | "REJECTED"
  | "CONFIRMED"
  | "FAILED";
export type Draft = Scope & {
  id: string;
  prompt: string;
  clientQuery: string;
  status: Status;
  version: number;
  plan: ProjectPlan | null;
  message: string | null;
};
export type Client = { id: string; name: string };
export type Project = {
  id: string;
  clientId: string;
  title: string;
  dueDate: string;
  taskCount: number;
};
export interface AccessReader {
  role(scope: Scope): Promise<string | null>;
  clientExists(workspaceId: string, clientId: string): Promise<boolean>;
  canAssign(workspaceId: string, userId: string): Promise<boolean>;
}
export interface DraftStore {
  findDraft(id: string, lock?: boolean): Promise<Draft | null>;
  insertDraft(draft: Draft): Promise<void>;
  saveDraft(draft: Draft): Promise<void>;
  findClients(workspaceId: string, query: string): Promise<Client[]>;
}
export interface ProjectStore {
  findProject(workspaceId: string, draftId: string): Promise<Project | null>;
  insertProject(
    scope: Scope,
    draftId: string,
    id: string,
    plan: ProjectPlan,
  ): Promise<Project>;
}
export interface OutboxStore {
  addJob(draftId: string): Promise<void>;
  pendingJobs(): Promise<string[]>;
  markPublished(draftId: string): Promise<void>;
}
export type Unit = AccessReader & DraftStore & ProjectStore & OutboxStore;
// Каждая операция в callback относится к одной транзакции. При исключении все записи откатываются.
export interface UnitOfWork {
  transaction<T>(work: (unit: Unit) => Promise<T>): Promise<T>;
}
export interface ModelGateway {
  propose(input: { prompt: string; client: Client }): Promise<unknown>;
}
export interface JobPublisher {
  publish(draftId: string): Promise<void>;
}
export interface ResultEvents {
  changed(draftId: string): Promise<void>;
}
