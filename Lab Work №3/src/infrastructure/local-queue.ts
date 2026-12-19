import { JobPublisher, ResultEvents } from "../application/ports";
import { PipelineOrchestrator } from "../application/pipeline";
export class LocalQueue implements JobPublisher {
  private readonly jobs = new Set<string>();
  async publish(id: string) {
    this.jobs.add(id);
  }
  async drain(worker: PipelineOrchestrator) {
    for (const id of this.jobs) {
      await worker.process(id);
      this.jobs.delete(id);
    }
  }
}
export class LocalEvents implements ResultEvents {
  readonly ids: string[] = [];
  async changed(id: string) {
    this.ids.push(id);
  }
}
