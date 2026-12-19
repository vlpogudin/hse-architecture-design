# Лабораторная работа №3. Принципы проектирования на уровне методов и классов

## Титульный блок

| Поле | Значение |
|---|---|
| **Учащийся** | Погудин Владислав Александрович |
| **Группа** | РИС-23-1 |
| **Вариант** | Тема ВКР «Разработка интеллектуальной CRM-системы для управления клиентами и проектами фрилансеров и малых команд» |
| **Ссылка на работу №1** | [Лабораторная работа №1](<../../Lab Work №1/docs/LAB_1_REPORT.md>) |
| **Ссылка на работу №2** | [Лабораторная работа №2](https://github.com/vlpogudin/hse-architecture-design/blob/21a843b/Lab%20Work%20%E2%84%962/docs/LAB_2_REPORT.md) |
| **Хранилище** | https://github.com/vlpogudin/hse-architecture-design |
| **Выбранный вариант использования** | UC-11 [FR-13] Создать проект и задачи с помощью ассистента |

**Тема:** Использование принципов проектирования на уровне методов и классов.

**Цель:** Получить опыт проектирования и реализации модулей с использованием принципов KISS, YAGNI, DRY, SOLID и других.

---

## Краткое описание выбранного варианта использования

Фрилансер или руководитель описывает будущий проект для существующего клиента, получает от ассистента черновик проекта и список задач, редактирует их и подтверждает создание. Сценарий выбран, поскольку он объединяет проверку прав, получение данных CRM, обработку запроса в фоне, валидацию и транзакционное сохранение проекта и задач. Участвующие компоненты: Backend API, AI Worker, хранилища данных.

---

## Оглавление

1. [Диаграмма контейнеров](#1-диаграмма-контейнеров)
2. [Диаграмма компонентов](#2-диаграмма-компонентов)
3. [Диаграмма последовательностей](#3-диаграмма-последовательностей)
4. [Модель базы данных](#4-модель-базы-данных)
5. [Применение основных принципов разработки](#5-применение-основных-принципов-разработки)
6. [Дополнительные принципы разработки](#6-дополнительные-принципы-разработки)

---

## 1. Диаграмма контейнеров

Используется диаграмма контейнеров из ЛР №2. Оранжевыми рамками выделены Backend API и AI Worker, для которых реализован сквозной сценарий UC-11.

![Диаграмма контейнеров](./c4/02-containers.png)

[Исходник draw.io](./c4/02-containers.drawio)

Backend API принимает запрос, предоставляет черновик пользователю и применяет подтвержденный план. AI Worker подготавливает предложение. PostgreSQL хранит состояние, проект и задачи, Redis с BullMQ используется для передачи заданий. Локальный учебный стенд использует те же прикладные сервисы и SQL-репозитории, но вместо целевой инфраструктуры применяет SQLite, локальную очередь и тестовый двойник модели.

---

## 2. Диаграмма компонентов

Для UC-11 детализированы Backend API и участвующие компоненты AI Worker. Оранжевыми рамками выделены компоненты, функции которых полностью или частично реализованы для UC-11. Storage Adapter не участвует в этом сценарии. В AI Worker проверка, получение контекста и сохранение результата реализованы как ограниченный пайплайн FR-13; не все компоненты целевой схемы выделены в самостоятельные классы учебного среза.

![Компоненты Backend API](./c4/03-components-api.png)

[Исходник draw.io](./c4/03-components-api.drawio)

| № | Компонент | Роль | Функциональное требование | Файл с кодом |
|---|---|---|---|---|
| 1 | API Layer | Входной адаптер | FR-13 | [HTTP](../src/api/http.ts), [NestJS](../src/api/target.ts) |
| 2 | Access Control | Проверка полномочий | FR-13, NFR-01 | [access.ts](../src/application/access.ts) |
| 3 | CRM Application Services | Создание проекта и задач | FR-13 | [projects.ts](../src/application/projects.ts) |
| 4 | AI Application Service | Жизненный цикл черновика | FR-13 | [ai-service.ts](../src/application/ai-service.ts) |
| 5 | Domain Model & Services | Правила и валидация плана | FR-13 | [plan.ts](../src/domain/plan.ts) |
| 6 | Repositories | Хранение данных, транзакции | FR-13, NFR-02 | [sql-repository.ts](../src/infrastructure/sql-repository.ts), [ports.ts](../src/application/ports.ts) |
| 7 | Outbox & Event Publisher | Публикация заданий | FR-13 | [outbox.ts](../src/application/outbox.ts), [redis.ts](../src/infrastructure/redis.ts) |

![Компоненты AI Worker](./c4/04-components-ai.png)

[Исходник draw.io](./c4/04-components-ai.drawio)

| № | Компонент | Роль | Функциональное требование | Файл с кодом |
|---|---|---|---|---|
| 1 | Queue Consumer | Получение задания | FR-13 | [worker.ts](../src/infrastructure/worker.ts), [local-queue.ts](../src/infrastructure/local-queue.ts) |
| 2 | Pipeline Orchestrator | Управление последовательностью операций сценария FR-13 | FR-13 | [pipeline.ts](../src/application/pipeline.ts) |
| 3 | Tool Registry & Retrieval | Поиск клиента в рабочем пространстве (фиксированный инструмент для FR-13) | FR-13 | [pipeline.ts](../src/application/pipeline.ts), [sql-repository.ts](../src/infrastructure/sql-repository.ts) |
| 4 | Access Control | Проверка прав | FR-13, NFR-01 | [access.ts](../src/application/access.ts) |
| 5 | Model Gateway | Получение предложения | FR-13 | [ports.ts](../src/application/ports.ts), [llm.ts](../src/infrastructure/llm.ts), [fixture.ts](../src/infrastructure/fixture.ts) |
| 6 | Verification | Проверка результата по правилам | FR-13, NFR-05 | [plan.ts](../src/domain/plan.ts), [pipeline.ts](../src/application/pipeline.ts) |
| 7 | Result Finalizer | Сохранение статуса и результата | FR-13 | [pipeline.ts](../src/application/pipeline.ts), метод `finish` |
| 8 | AI Repositories | Хранение черновика и поиск клиента | FR-13 | [sql-repository.ts](../src/infrastructure/sql-repository.ts) |
| 9 | Event Publisher | Уведомление о состоянии | FR-13 | [redis.ts](../src/infrastructure/redis.ts), [local-queue.ts](../src/infrastructure/local-queue.ts) |

---

## 3. Диаграмма последовательностей

Диаграммы показывают последовательность действий для UC-11: подготовку черновика проекта и его подтверждение пользователем.

### Подготовка черновика

![Подготовка черновика](./sequence.png)

[Исходник draw.io](./sequence.drawio)

### Подтверждение и сохранение проекта

![Подтверждение и сохранение проекта](./sequence-confirm.png)

[Исходник draw.io](./sequence-confirm.drawio)

**Пояснения к сценарию:**

Backend проверяет права пользователя, сохраняет запрос и возвращает ответ HTTP 202. AI Worker получает задание из очереди, ищет клиента и подготавливает черновик. Если данных недостаточно, система запрашивает уточнение. Пользователь получает черновик через API и может изменить или отклонить его. При подтверждении Backend повторно проверяет права и версию черновика, после чего сохраняет проект, участников и задачи в одной транзакции. Повторное подтверждение той же версии черновика возвращает уже созданный проект. Если версия устарела, система возвращает HTTP 409. При ошибке сохранения транзакция откатывается.

---

## 4. Модель базы данных

![Модель базы данных](./database.png)

[Исходник draw.io](./database.drawio) | [SQL-схема](../src/infrastructure/schema.sql)

**Пояснения:**

Одно рабочее пространство содержит клиентов и участников. Пользователь может состоять в нескольких рабочих пространствах через таблицу `workspace_memberships`. У клиента может быть несколько проектов. Проект, созданный по сценарию UC-11, содержит хотя бы одну задачу и одного участника. Исполнитель задачи может быть не назначен.

Черновик связан с автором и может породить не более одного проекта. Для передачи задания при создании черновика добавляется запись в Outbox. Составные внешние ключи не позволяют связать данные разных рабочих пространств.

Наличие задач и участников обеспечивает логика приложения. В рамках этого сценария каждый проект создается из черновика.

---

## 5. Применение основных принципов разработки

| Принцип | Где применен | Фрагмент / файл | Что дает |
|---|---|---|---|
| KISS | Проверка версии черновика | [plan.ts](../src/domain/plan.ts) | Простая проверка входного значения |
| YAGNI | Пайплайн FR-13 | [pipeline.ts](../src/application/pipeline.ts) | Нет автономных агентов, RAG и отдельных моделей для этапов |
| DRY | Проверка плана | [plan.ts](../src/domain/plan.ts), [ai-service.ts](../src/application/ai-service.ts), [pipeline.ts](../src/application/pipeline.ts) | Одни правила для ответа модели, редактирования и подтверждения |
| SRP | Полномочия и бизнес-сценарий | [access.ts](../src/application/access.ts), [ai-service.ts](../src/application/ai-service.ts) | Изменение правил доступа не требует переписывать сценарий |
| OCP | Интеграция с LLM | [ports.ts](../src/application/ports.ts), [llm.ts](../src/infrastructure/llm.ts) | Новый адаптер не требует изменения оркестратора |
| LSP | Подстановка реализации базы данных | [sqlite.ts](../src/infrastructure/sqlite.ts), [postgres.ts](../src/infrastructure/postgres.ts) | `SqlUnitOfWork` принимает обе реализации через общий интерфейс `SqlDatabase` |
| ISP | Разделение портов | [ports.ts](../src/application/ports.ts), [access.ts](../src/application/access.ts) | `AccessControl` использует интерфейс для проверки доступа |
| DIP | Зависимости прикладного слоя | [pipeline.ts](../src/application/pipeline.ts), [ports.ts](../src/application/ports.ts) | Прикладная логика не зависит от Redis, PostgreSQL или конкретной LLM |

### 5.1 KISS - «делай проще»

**Что означает:** решение должно быть как можно проще.

**Где:** `src/domain/plan.ts`.

```typescript
export function parseVersion(value: unknown): number {
  requireRule(
    Number.isSafeInteger(value) && Number(value) >= 1,
    400,
    "INVALID_VERSION",
  );
  return Number(value);
}
```

**Что дает:** функция проверяет, что версия — положительное целое число, и возвращает её. Для одной проверки не нужна отдельная система обработки версий.

### 5.2 YAGNI - «не понадобится - не делай»

**Что означает:** не нужно добавлять функциональность, которая пока не требуется.

**Где:** `src/application/pipeline.ts`.

```typescript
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
```

**Что дает:** система ищет клиента по имени и при неоднозначности запрашивает уточнение. Для текущего сценария ограничились этим поиском и не стали заранее добавлять семантический поиск или универсального агента.

### 5.3 DRY - «не повторяйся»

**Что означает:** общую логику следует хранить в одном месте, а не дублировать.

**Где:** `domain/plan.ts`, `application/ai-service.ts`, `application/pipeline.ts` (все в `src/`).

```typescript
// pipeline.ts: результат модели
plan = parsePlan({ ...(raw as object), clientId: input.clients[0].id });
// ai-service.ts: изменение черновика
const plan = parsePlan(body);
// ai-service.ts: подтверждение
const plan = parsePlan(draft.plan);
```

**Что дает:** название проекта, даты и задачи проверяются одной функцией parsePlan. При изменении правил достаточно обновить их в одном месте.

### 5.4 SRP - принцип единственной ответственности

**Что означает:** у класса или модуля должна быть одна основная ответственность.

**Где:** `src/application/access.ts`, `src/application/ai-service.ts`.

```typescript
async requireCreate(scope: Scope): Promise<void> {
  const role = await this.reader.role(scope);
  requireRule(role === "OWNER" || role === "MANAGER", 403, "FORBIDDEN");
}
```

**Что дает:** AccessControl проверяет права пользователя, AI Application Service управляет черновиком. Правила доступа можно менять отдельно от логики работы с черновиком.

Например, при редактировании `AiApplicationService` сохраняет новую версию черновика, а не определяет правила ролей самостоятельно:

```typescript
const next = { ...draft, plan, version: draft.version + 1 };
await unit.saveDraft(next);
return next;
```

### 5.5 OCP - принцип открытости/закрытости

**Что означает:** поведение системы можно расширять без изменения существующей логики.

**Где:** `src/application/ports.ts`, `src/infrastructure/fixture.ts`, `src/infrastructure/llm.ts`.

```typescript
export interface ModelGateway {
  propose(input: { prompt: string; client: Client }): Promise<unknown>;
}
```

В проекте уже есть две реализации интерфейса: `FixtureModelGateway` для локального стенда и `ApiModelGateway` для внешней модели. Пайплайн вызывает общий метод:

```typescript
const raw = await this.model.propose({
  prompt: input.draft.prompt,
  client: input.clients[0],
});
```

**Что дает:** для подключения другого поставщика можно добавить адаптер `ModelGateway` и передать его пайплайну. Сам вызов `propose` менять не требуется.

### 5.6 LSP - принцип подстановки Барбары Лисков

**Что означает:** одну реализацию можно заменить другой, если обе соблюдают общий контракт.

**Где:** `src/infrastructure/sql-repository.ts`, `src/infrastructure/sqlite.ts`, `src/infrastructure/postgres.ts`.

```typescript
export interface SqlDatabase {
  transaction<T>(work: (db: SqlConnection) => Promise<T>): Promise<T>;
}
```

Обе реализации объявлены с этим интерфейсом:

```typescript
// sqlite.ts
export class SqliteDatabase implements SqlDatabase {
  // ...
}

// postgres.ts
export class PostgresDatabase implements SqlDatabase {
  // ...
}
```

`SqlUnitOfWork` принимает базу через общий интерфейс:

```typescript
constructor(private readonly database: SqlDatabase) {}
```

**Что дает:** `SqlUnitOfWork` может работать с SQLite или PostgreSQL через один интерфейс. От обеих реализаций ожидается сохранение изменений при успехе и откат при ошибке. Проверка этого поведения на SQLite не доказывает его для PostgreSQL, поэтому при подключении PostgreSQL нужно отдельно проверить транзакции.

### 5.7 ISP - принцип разделения интерфейсов

**Что означает:** компонент должен зависеть только от тех методов, которые ему нужны.

**Где:** `src/application/ports.ts`, `src/application/access.ts`.

```typescript
export interface AccessReader {
  role(scope: Scope): Promise<string | null>;
  clientExists(workspaceId: string, clientId: string): Promise<boolean>;
  canAssign(workspaceId: string, userId: string): Promise<boolean>;
}

export interface OutboxStore {
  addJob(draftId: string): Promise<void>;
  pendingJobs(): Promise<string[]>;
  markPublished(draftId: string): Promise<void>;
}
```

**Что дает:** `AccessControl` использует `AccessReader` для проверки прав. Методы работы с заданиями находятся отдельно, в `OutboxStore`, и не нужны компоненту проверки доступа.

### 5.8 DIP - принцип инверсии зависимостей

**Что означает:** прикладная логика должна зависеть от интерфейсов, а не от конкретных реализаций.

**Где:** `src/application/pipeline.ts`.

```typescript
constructor(
  private readonly uow: UnitOfWork,
  private readonly model: ModelGateway,
  private readonly events: ResultEvents,
) {}
```

**Что дает:** пайплайн получает хранилище, модель и механизм уведомлений через интерфейсы. Поэтому его можно проверить с тестовыми реализациями и подключить к целевой инфраструктуре.

Например, локальный стенд создаёт конкретные реализации и передаёт их пайплайну:

```typescript
const uow = new SqlUnitOfWork(db);
const worker = new PipelineOrchestrator(uow, model, resultEvents ?? events);
```

### Проверка реализации

Для запуска из каталога `Lab Work №3` требуется Node.js 22.13+ и npm:

```powershell
npm ci --ignore-scripts
npm test
npm run demo
npm run build:target
```

---

## 6. Дополнительные принципы разработки

### 6.1 BDUF - масштабное проектирование прежде всего

**Что это:** детальное проектирование всей системы до начала реализации.

**Применимость в проекте:** в ЛР №2 определены основные компоненты CRM и их взаимодействие. Детали классов и отдельных сценариев уточняем при реализации.

**Заключение:** отклоняем полную предварительную детализацию. Общую архитектуру определяем заранее, детали уточняем по мере разработки и тестирования.

### 6.2 SoC - разделение ответственности

**Что это:** разделение программы по самостоятельным областям ответственности.

**Применимость в проекте:** Backend API обрабатывает запросы пользователя, AI Worker готовит предложения, доменный код проверяет правила, репозитории работают с данными.

**Заключение:** применяем, поскольку такое разделение позволяет проверять и изменять части системы независимо друг от друга.

### 6.3 MVP - минимально жизнеспособный продукт

**Что это:** первая версия продукта с минимальным набором функций, позволяющим решать основную задачу пользователя.

**Применимость в проекте:** для первой версии выбраны требования с приоритетом Must из ЛР №1. В них входят основные операции CRM и создание проекта с помощью ассистента.

**Заключение:** применяем, чтобы проверить полезность основных функций до расширения системы.

### 6.4 PoC - доказательство концепции

**Что это:** ограниченный эксперимент для проверки осуществимости выбранного решения.

**Применимость в проекте:** тестовый стенд проверяет сохранение проекта и задач, редактирование черновика и защиту от повторного создания проекта. Отдельный эксперимент с реальной языковой моделью нужен для проверки качества плана, времени ответа и стоимости.

**Заключение:** применяем, чтобы проверить ключевые решения до разработки полной версии системы.
