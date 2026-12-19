import "reflect-metadata";
import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpException,
  Module,
  Param,
  Patch,
  Post,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import IORedis from "ioredis";
import { AiApplicationService } from "../application/ai-service";
import { OutboxPublisher } from "../application/outbox";
import { PostgresDatabase } from "../infrastructure/postgres";
import { RedisQueue } from "../infrastructure/redis";
import { SqlUnitOfWork } from "../infrastructure/sql-repository";
import { newId } from "../infrastructure/id";
import { RuleError, requireRule, Scope } from "../domain/plan";
const db = new PostgresDatabase(process.env.DATABASE_URL!);
const redis = new IORedis(process.env.REDIS_URL ?? "redis://127.0.0.1:6379");
const uow = new SqlUnitOfWork(db);
const service = new AiApplicationService(uow, newId);
const queue = new RedisQueue(redis);
const publisher = new OutboxPublisher(uow, queue);
async function invoke<T>(
  cookie: string | undefined,
  fn: (s: Scope) => Promise<T>,
) {
  try {
    const id = (cookie ?? "").match(/(?:^|;\s*)sid=([^;]+)/)?.[1];
    requireRule(id, 401, "UNAUTHENTICATED");
    const raw = await redis.get("lab3:session:" + id);
    requireRule(raw, 401, "UNAUTHENTICATED");
    const scope = JSON.parse(raw) as Scope;
    return await fn(scope);
  } catch (e) {
    if (e instanceof RuleError)
      throw new HttpException({ error: e.code }, e.status);
    throw e;
  }
}
@Controller("ai/drafts")
class DraftController {
  @Post() @HttpCode(202) request(
    @Headers("cookie") c: string,
    @Body() b: unknown,
  ) {
    return invoke(c, (s) => service.request(s, b));
  }
  @Get(":id") get(@Headers("cookie") c: string, @Param("id") id: string) {
    return invoke(c, (s) => service.get(s, id));
  }
  @Patch(":id") edit(
    @Headers("cookie") c: string,
    @Param("id") id: string,
    @Body() b: { version?: unknown; plan?: unknown },
  ) {
    return invoke(c, (s) => service.edit(s, id, b?.version, b?.plan));
  }
  @Post(":id/confirm") @HttpCode(200) confirm(
    @Headers("cookie") c: string,
    @Param("id") id: string,
    @Body() b: { version?: unknown },
  ) {
    return invoke(c, (s) => service.confirm(s, id, b?.version));
  }
  @Post(":id/reject") @HttpCode(200) reject(
    @Headers("cookie") c: string,
    @Param("id") id: string,
    @Body() b: { version?: unknown },
  ) {
    return invoke(c, (s) => service.reject(s, id, b?.version));
  }
}
@Module({ controllers: [DraftController] })
class AppModule {}
async function main() {
  const app = await NestFactory.create(AppModule);
  let busy = false;
  const timer = setInterval(() => {
    if (busy) return;
    busy = true;
    void publisher
      .flush()
      .catch(console.error)
      .finally(() => {
        busy = false;
      });
  }, 1000);
  await app.listen(3000, "127.0.0.1");
  process.on(
    "SIGINT",
    () =>
      void (async () => {
        clearInterval(timer);
        await app.close();
        await queue.close();
        await redis.quit();
        await db.close();
      })(),
  );
}
void main();
