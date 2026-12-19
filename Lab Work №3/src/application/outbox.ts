import { JobPublisher, UnitOfWork } from "./ports";
export class OutboxPublisher {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly queue: JobPublisher,
  ) {}
  async flush(): Promise<void> {
    const ids = await this.uow.transaction((unit) => unit.pendingJobs());
    for (const id of ids) {
      await this.queue.publish(id);
      await this.uow.transaction((unit) => unit.markPublished(id));
    }
  }
}
