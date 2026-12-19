import IORedis from "ioredis";
import { Worker } from "bullmq";
import { PipelineOrchestrator } from "../application/pipeline";
import { SqlUnitOfWork } from "./sql-repository";
import { PostgresDatabase } from "./postgres";
import { RedisEvents, QUEUE } from "./redis";
import { FixtureModelGateway } from "./fixture";
import { ApiModelGateway } from "./llm";
const database = new PostgresDatabase(process.env.DATABASE_URL!);
const redis = new IORedis(process.env.REDIS_URL ?? "redis://127.0.0.1:6379", {
  maxRetriesPerRequest: null,
});
const model = process.env.LLM_BASE_URL
  ? new ApiModelGateway(
      process.env.LLM_BASE_URL,
      process.env.LLM_API_KEY!,
      process.env.LLM_MODEL!,
    )
  : new FixtureModelGateway();
const pipeline = new PipelineOrchestrator(
  new SqlUnitOfWork(database),
  model,
  new RedisEvents(redis),
);
const worker = new Worker(
  QUEUE,
  async (job) => pipeline.process(job.data.draftId),
  { connection: redis, concurrency: 1 },
);
worker.on("failed", (job) => {
  if (job && job.attemptsMade >= (job.opts.attempts ?? 1))
    void pipeline.fail(job.data.draftId).catch(console.error);
});
worker.on("error", console.error);
console.log("AI Worker запущен");
process.on(
  "SIGINT",
  () =>
    void (async () => {
      await worker.close();
      await redis.quit();
      await database.close();
    })(),
);
