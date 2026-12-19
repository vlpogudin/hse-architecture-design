CREATE TABLE workspaces (id UUID NOT NULL PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE users (id UUID NOT NULL PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE workspace_memberships (
  workspace_id UUID NOT NULL REFERENCES workspaces(id), user_id UUID NOT NULL REFERENCES users(id),
  role TEXT NOT NULL CHECK (role IN ('OWNER','MANAGER','EXECUTOR','CUSTOMER')),
  PRIMARY KEY(workspace_id,user_id)
);
CREATE TABLE clients (
  workspace_id UUID NOT NULL REFERENCES workspaces(id), id UUID NOT NULL, name TEXT NOT NULL, name_key TEXT NOT NULL,
  PRIMARY KEY(workspace_id,id)
);
CREATE INDEX clients_name_idx ON clients(workspace_id,name_key);
CREATE TABLE ai_drafts (
  id UUID NOT NULL PRIMARY KEY, workspace_id UUID NOT NULL, user_id UUID NOT NULL,
  prompt TEXT NOT NULL, client_query TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('QUEUED','READY','CLARIFICATION_REQUIRED','REJECTED','CONFIRMED','FAILED')),
  version INTEGER NOT NULL CHECK(version>=1), plan_json JSONB, message TEXT,
  UNIQUE(workspace_id,id), FOREIGN KEY(workspace_id,user_id) REFERENCES workspace_memberships(workspace_id,user_id)
);
CREATE TABLE projects (
  workspace_id UUID NOT NULL, id UUID NOT NULL, client_id UUID NOT NULL, source_draft_id UUID NOT NULL,
  title TEXT NOT NULL, due_date DATE NOT NULL, status TEXT NOT NULL CHECK(status='NEW'),
  PRIMARY KEY(workspace_id,id), UNIQUE(workspace_id,source_draft_id),
  FOREIGN KEY(workspace_id,client_id) REFERENCES clients(workspace_id,id),
  FOREIGN KEY(workspace_id,source_draft_id) REFERENCES ai_drafts(workspace_id,id)
);
CREATE TABLE project_members (
  workspace_id UUID NOT NULL, project_id UUID NOT NULL, user_id UUID NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('MANAGER','EXECUTOR')),
  PRIMARY KEY(workspace_id,project_id,user_id),
  FOREIGN KEY(workspace_id,project_id) REFERENCES projects(workspace_id,id),
  FOREIGN KEY(workspace_id,user_id) REFERENCES workspace_memberships(workspace_id,user_id)
);
CREATE TABLE tasks (
  workspace_id UUID NOT NULL, id UUID NOT NULL, project_id UUID NOT NULL, assignee_id UUID,
  title TEXT NOT NULL, due_date DATE, status TEXT NOT NULL CHECK(status='TODO'),
  PRIMARY KEY(workspace_id,id), FOREIGN KEY(workspace_id,project_id) REFERENCES projects(workspace_id,id),
  FOREIGN KEY(workspace_id,project_id,assignee_id) REFERENCES project_members(workspace_id,project_id,user_id)
);
CREATE TABLE outbox (
  draft_id UUID NOT NULL PRIMARY KEY REFERENCES ai_drafts(id), published INTEGER NOT NULL CHECK(published IN (0,1))
);
