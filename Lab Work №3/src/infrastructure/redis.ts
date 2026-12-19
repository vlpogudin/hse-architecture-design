import IORedis from "ioredis";
import { Queue } from "bullmq";
import { JobPublisher, ResultEvents } from "../application/ports";
export const QUEUE = "lab3-ai-interactive";
export class RedisQueue implements JobPublisher {
  private readonly queue: Queue;
  constructor(connection: IORedis) {
    this.queue = new Queue(QUEUE, { connection });
  }
  async publish(draftId: string) {
    await this.queue.add(
      "plan",
      { draftId },
      {
        jobId: draftId,
        attempts: 3,
        backoff: { type: "exponential", delay: 1000 },
      },
    );
  }
  close() {
    return this.queue.close();
  }
}
export class RedisEvents implements ResultEvents {
  constructor(private readonly redis: IORedis) {}
  async changed(id: string) {
    await this.redis.publish("lab3:ai:changed", JSON.stringify({ id }));
  }
}
