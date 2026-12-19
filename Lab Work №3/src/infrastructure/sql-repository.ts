import { ProjectPlan, Scope } from "../domain/plan";
import { Client, Draft, Project, Unit, UnitOfWork } from "../application/ports";
import { newId } from "./id";
export type Param = string | number | null;
export interface SqlConnection {
  query<T extends object>(statement: string, params?: Param[]): Promise<T[]>;
  readonly lockSuffix: string;
}
export interface SqlDatabase {
  transaction<T>(work: (db: SqlConnection) => Promise<T>): Promise<T>;
}
export class SqlUnitOfWork implements UnitOfWork {
  constructor(private readonly database: SqlDatabase) {}
  transaction<T>(work: (unit: Unit) => Promise<T>): Promise<T> {
    return this.database.transaction((db) => work(new SqlRepository(db)));
  }
}
type DraftRow = {
  id: string;
  workspace_id: string;
  user_id: string;
  prompt: string;
  client_query: string;
  status: Draft["status"];
  version: number;
  plan_json: string | null;
  message: string | null;
};
export class SqlRepository implements Unit {
  constructor(private readonly db: SqlConnection) {}
  async role(scope: Scope) {
    const rows = await this.db.query<{ role: string }>(
      "SELECT role FROM workspace_memberships WHERE workspace_id=$1 AND user_id=$2",
      [scope.workspaceId, scope.userId],
    );
    return rows[0]?.role ?? null;
  }
  async clientExists(workspaceId: string, clientId: string) {
    return (
      (
        await this.db.query(
          "SELECT id FROM clients WHERE workspace_id=$1 AND id=$2",
          [workspaceId, clientId],
        )
      ).length === 1
    );
  }
  async canAssign(workspaceId: string, userId: string) {
    return (
      (
        await this.db.query(
          "SELECT user_id FROM workspace_memberships WHERE workspace_id=$1 AND user_id=$2 AND role IN ('OWNER','MANAGER','EXECUTOR')",
          [workspaceId, userId],
        )
      ).length === 1
    );
  }
  async findClients(workspaceId: string, query: string): Promise<Client[]> {
    return this.db.query<Client>(
      "SELECT id, name FROM clients WHERE workspace_id=$1 AND name_key=$2 ORDER BY id LIMIT 2",
      [workspaceId, query.trim().toLocaleLowerCase("ru-RU")],
    );
  }
  async findDraft(id: string, lock = false): Promise<Draft | null> {
    const [row] = await this.db.query<DraftRow>(
      "SELECT id, workspace_id, user_id, prompt, client_query, status, version, CAST(plan_json AS TEXT) AS plan_json, message FROM ai_drafts WHERE id=$1" +
        (lock ? this.db.lockSuffix : ""),
      [id],
    );
    return row
      ? {
          id: row.id,
          workspaceId: row.workspace_id,
          userId: row.user_id,
          prompt: row.prompt,
          clientQuery: row.client_query,
          status: row.status,
          version: row.version,
          plan: row.plan_json === null ? null : JSON.parse(row.plan_json),
          message: row.message,
        }
      : null;
  }
  async insertDraft(d: Draft) {
    await this.db.query(
      "INSERT INTO ai_drafts(id,workspace_id,user_id,prompt,client_query,status,version,plan_json,message) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",
      [
        d.id,
        d.workspaceId,
        d.userId,
        d.prompt,
        d.clientQuery,
        d.status,
        d.version,
        d.plan ? JSON.stringify(d.plan) : null,
        d.message,
      ],
    );
  }
  async saveDraft(d: Draft) {
    await this.db.query(
      "UPDATE ai_drafts SET status=$1,version=$2,plan_json=$3,message=$4 WHERE id=$5",
      [
        d.status,
        d.version,
        d.plan ? JSON.stringify(d.plan) : null,
        d.message,
        d.id,
      ],
    );
  }
  async findProject(
    workspaceId: string,
    draftId: string,
  ): Promise<Project | null> {
    const [p] = await this.db.query<{
      id: string;
      client_id: string;
      title: string;
      due_date: string;
      task_count: string | number;
    }>(
      "SELECT p.id,p.client_id,p.title,CAST(p.due_date AS TEXT) AS due_date,(SELECT COUNT(*) FROM tasks t WHERE t.workspace_id=p.workspace_id AND t.project_id=p.id) AS task_count FROM projects p WHERE p.workspace_id=$1 AND p.source_draft_id=$2",
      [workspaceId, draftId],
    );
    return p
      ? {
          id: p.id,
          clientId: p.client_id,
          title: p.title,
          dueDate: p.due_date,
          taskCount: Number(p.task_count),
        }
      : null;
  }
  async insertProject(
    scope: Scope,
    draftId: string,
    id: string,
    plan: ProjectPlan,
  ): Promise<Project> {
    await this.db.query(
      "INSERT INTO projects(workspace_id,id,client_id,source_draft_id,title,due_date,status) VALUES($1,$2,$3,$4,$5,$6,$7)",
      [
        scope.workspaceId,
        id,
        plan.clientId,
        draftId,
        plan.title,
        plan.dueDate,
        "NEW",
      ],
    );
    await this.db.query(
      "INSERT INTO project_members(workspace_id,project_id,user_id,role) VALUES($1,$2,$3,$4)",
      [scope.workspaceId, id, scope.userId, "MANAGER"],
    );
    const assignees = new Set(
      plan.tasks.flatMap((t) =>
        t.assigneeId && t.assigneeId !== scope.userId ? [t.assigneeId] : [],
      ),
    );
    for (const userId of assignees)
      await this.db.query(
        "INSERT INTO project_members(workspace_id,project_id,user_id,role) VALUES($1,$2,$3,$4)",
        [scope.workspaceId, id, userId, "EXECUTOR"],
      );
    for (const task of plan.tasks)
      await this.db.query(
        "INSERT INTO tasks(workspace_id,id,project_id,assignee_id,title,due_date,status) VALUES($1,$2,$3,$4,$5,$6,$7)",
        [
          scope.workspaceId,
          newId(),
          id,
          task.assigneeId,
          task.title,
          task.dueDate,
          "TODO",
        ],
      );
    return {
      id,
      clientId: plan.clientId,
      title: plan.title,
      dueDate: plan.dueDate,
      taskCount: plan.tasks.length,
    };
  }
  async addJob(id: string) {
    await this.db.query("INSERT INTO outbox(draft_id,published) VALUES($1,0)", [
      id,
    ]);
  }
  async pendingJobs() {
    return (
      await this.db.query<{ draft_id: string }>(
        "SELECT draft_id FROM outbox WHERE published=0 ORDER BY draft_id LIMIT 100",
      )
    ).map((r) => r.draft_id);
  }
  async markPublished(id: string) {
    await this.db.query("UPDATE outbox SET published=1 WHERE draft_id=$1", [
      id,
    ]);
  }
}
