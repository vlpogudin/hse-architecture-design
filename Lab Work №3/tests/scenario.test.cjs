const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createStand } = require("../dist/infrastructure/stand");
const { ids, FixtureModelGateway } = require("../dist/infrastructure/fixture");
const { OutboxPublisher } = require("../dist/application/outbox");
const scope = { workspaceId: ids.workspace, userId: ids.manager };
const req = { clientQuery: "Альфа", prompt: "Сайт до 2027-01-30" };
const count = (s, t) =>
  s.db.raw.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n;
async function ready(s) {
  const d = await s.service.request(scope, req);
  await s.runJobs();
  return s.service.get(scope, d.id);
}
function setup(t, model, events) {
  const s = createStand(model, events);
  t.after(() => s.db.raw.close());
  return s;
}
test("черновик не создаёт проект; редактирование; повторное подтверждение без дублей", async (t) => {
  const s = setup(t);
  const d = await ready(s);
  assert.equal(d.status, "READY");
  assert.equal(count(s, "projects"), 0);
  d.plan.tasks[0].assigneeId = ids.executor;
  const e = await s.service.edit(scope, d.id, d.version, {
    ...d.plan,
    title: "Новый сайт",
  });
  const [a, b] = await Promise.all([
    s.service.confirm(scope, d.id, e.version),
    s.service.confirm(scope, d.id, e.version),
  ]);
  assert.deepEqual(a, b);
  assert.equal(a.title, "Новый сайт");
  assert.equal(count(s, "projects"), 1);
  assert.equal(count(s, "tasks"), 3);
  assert.equal(count(s, "project_members"), 2);
});
test("ошибка на второй задаче откатывает проект и первую задачу", async (t) => {
  const s = setup(t);
  const d = await ready(s);
  s.db.raw.exec(
    "CREATE TRIGGER fail_task BEFORE INSERT ON tasks WHEN NEW.title='Подготовить макет' BEGIN SELECT RAISE(ABORT,'test failure'); END",
  );
  await assert.rejects(s.service.confirm(scope, d.id, d.version));
  assert.equal(count(s, "projects"), 0);
  assert.equal(count(s, "tasks"), 0);
  assert.equal(count(s, "project_members"), 0);
  assert.equal((await s.service.get(scope, d.id)).status, "READY");
});
test("чужое пространство и исполнитель не получают доступ", async (t) => {
  const s = setup(t);
  const d = await ready(s);
  await assert.rejects(
    s.service.get(
      { workspaceId: ids.otherWorkspace, userId: ids.stranger },
      d.id,
    ),
    { code: "DRAFT_NOT_FOUND" },
  );
  await assert.rejects(
    s.service.request(
      { workspaceId: ids.workspace, userId: ids.executor },
      req,
    ),
    { code: "FORBIDDEN" },
  );
  await assert.rejects(
    s.service.edit(scope, d.id, d.version, {
      ...d.plan,
      clientId: ids.otherClient,
    }),
    { code: "CLIENT_NOT_AVAILABLE" },
  );
});
test("неоднозначный клиент требует уточнения; модель не вызывается", async (t) => {
  const s = setup(t, {
    async propose() {
      throw Error("must not call");
    },
  });
  s.db.raw
    .prepare("INSERT INTO clients VALUES(?,?,?,?)")
    .run(ids.workspace, "duplicate", "Альфа", "альфа");
  const d = await ready(s);
  assert.equal(d.status, "CLARIFICATION_REQUIRED");
  assert.equal(count(s, "projects"), 0);
});
test("устаревшая версия, отказ от черновика", async (t) => {
  const s = setup(t);
  const d = await ready(s);
  await s.service.reject(scope, d.id, d.version);
  await assert.rejects(s.service.confirm(scope, d.id, d.version), {
    code: "STALE_OR_NOT_READY",
  });
  assert.equal(count(s, "projects"), 0);
});
test("outbox остаётся при сбое очереди, публикация повторяется", async (t) => {
  const s = setup(t);
  const d = await s.service.request(scope, req);
  await assert.rejects(
    new OutboxPublisher(s.uow, {
      async publish() {
        throw Error("unavailable");
      },
    }).flush(),
  );
  assert.equal(
    s.db.raw.prepare("SELECT published FROM outbox").get().published,
    0,
  );
  await s.runJobs();
  assert.equal((await s.service.get(scope, d.id)).status, "READY");
});
test("отзыв роли до подтверждения запрещает операцию", async (t) => {
  const s = setup(t);
  const d = await ready(s);
  s.db.raw
    .prepare("UPDATE workspace_memberships SET role=? WHERE user_id=?")
    .run("EXECUTOR", ids.manager);
  await assert.rejects(s.service.confirm(scope, d.id, d.version), {
    code: "FORBIDDEN",
  });
  assert.equal(count(s, "projects"), 0);
});
test("подмена реализации ModelGateway сохраняет контракт; недостаток данных", async (t) => {
  const s = setup(t, {
    async propose() {
      return null;
    },
  });
  const d = await ready(s);
  assert.equal(d.status, "CLARIFICATION_REQUIRED");
  assert.equal(count(s, "projects"), 0);
});
test("полный HTTP-срез, включая отсутствие сессии", async (t) => {
  const s = setup(t);
  await new Promise((r) => s.server.listen(0, "127.0.0.1", r));
  t.after(() => s.server.close());
  const base = `http://127.0.0.1:${s.server.address().port}/ai/drafts`;
  assert.equal((await fetch(base)).status, 401);
  const headers = {
    cookie: `sid=${s.token}`,
    "content-type": "application/json",
  };
  let res = await fetch(base, {
    method: "POST",
    headers,
    body: JSON.stringify(req),
  });
  assert.equal(res.status, 202);
  const j = await res.json();
  await s.runJobs();
  const d = await (await fetch(base + "/" + j.id, { headers })).json();
  res = await fetch(base + "/" + j.id + "/confirm", {
    method: "POST",
    headers,
    body: JSON.stringify({ version: d.version }),
  });
  assert.equal(res.status, 200);
  assert.equal(count(s, "tasks"), 3);
});

test("ограничение тела HTTP-запроса учитывает размер в байтах", async (t) => {
  const s = setup(t);
  await new Promise((resolve) => s.server.listen(0, "127.0.0.1", resolve));
  t.after(() => s.server.close());

  const response = await fetch(
    `http://127.0.0.1:${s.server.address().port}/ai/drafts`,
    {
      method: "POST",
      headers: { cookie: `sid=${s.token}`, "content-type": "application/json" },
      body: JSON.stringify({ clientQuery: "Альфа", prompt: "я".repeat(33000) }),
    },
  );

  assert.equal(response.status, 413);
  assert.equal((await response.json()).error, "BODY_TOO_LARGE");
});
