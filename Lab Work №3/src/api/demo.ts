import { AddressInfo } from "node:net";
import { createStand } from "../infrastructure/stand";
import { ids } from "../infrastructure/fixture";
async function main() {
  const s = createStand();
  await new Promise<void>((resolve) =>
    s.server.listen(0, "127.0.0.1", resolve),
  );
  const base = `http://127.0.0.1:${(s.server.address() as AddressInfo).port}/ai/drafts`;
  async function call(path: string, method = "GET", body?: unknown) {
    console.log(`  Клиент → API: ${method} /ai/drafts${path}`);
    if (body !== undefined) {
      console.log("  Тело запроса:");
      console.log(JSON.stringify(body, null, 2));
    }
    const response = await fetch(base + path, {
      method,
      headers: { cookie: `sid=${s.token}`, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await response.json();
    console.log(`  API → клиент: HTTP ${response.status}`);
    console.log("  Ответ:");
    console.log(JSON.stringify(data, null, 2));
    if (!response.ok) throw new Error("HTTP " + response.status);
    return data;
  }
  try {
    console.log("Демонстрация: создание проекта и задач для клиента Альфа");
    console.log("Используются тестовые данные и тестовая модель.\n");
    console.log("1. Отправляем запрос на создание черновика");
    const job = await call("", "POST", {
      clientQuery: "Альфа",
      prompt: "Разработать сайт до 2027-01-30",
    });
    console.log("\n2. Обработчик очереди подготавливает черновик");
    await s.runJobs();
    console.log("\n3. Получаем готовый черновик");
    const draft = await call("/" + job.id);
    draft.plan.tasks[0].assigneeId = ids.executor;
    draft.plan.title = "Сайт клиента Альфа";
    console.log("\n4. Меняем название проекта и назначаем исполнителя");
    const edited = await call("/" + job.id, "PATCH", {
      version: draft.version,
      plan: draft.plan,
    });
    console.log("\n5. Подтверждаем создание проекта и задач");
    const project = await call("/" + job.id + "/confirm", "POST", {
      version: edited.version,
    });
    console.log("\n6. Повторяем подтверждение и проверяем защиту от дублей");
    const repeated = await call("/" + job.id + "/confirm", "POST", {
      version: edited.version,
    });
    const projectCount = s.db.raw.prepare("SELECT COUNT(*) AS n FROM projects").get()?.n;
    const taskCount = s.db.raw.prepare("SELECT COUNT(*) AS n FROM tasks").get()?.n;
    console.log("\nИтог:");
    console.log(`  Один и тот же проект: ${project.id === repeated.id ? "да" : "нет"}`);
    console.log(`  Проектов в базе: ${projectCount}`);
    console.log(`  Задач в базе: ${taskCount}`);
    if (project.id !== repeated.id || projectCount !== 1 || taskCount !== 3) {
      throw new Error("Результат демонстрации не соответствует ожиданиям");
    }
  } finally {
    s.server.close();
    s.db.raw.close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
