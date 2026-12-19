import { ModelGateway } from "../application/ports";
export const ids = {
  workspace: "018f0000-0000-7000-8000-000000000001",
  otherWorkspace: "018f0000-0000-7000-8000-000000000002",
  manager: "018f0000-0000-7000-8000-000000000011",
  executor: "018f0000-0000-7000-8000-000000000012",
  stranger: "018f0000-0000-7000-8000-000000000013",
  client: "018f0000-0000-7000-8000-000000000021",
  otherClient: "018f0000-0000-7000-8000-000000000022",
};
export class FixtureModelGateway implements ModelGateway {
  async propose({ prompt }: { prompt: string }): Promise<unknown> {
    if (!/сайт/i.test(prompt) || !/\d{4}-\d{2}-\d{2}/.test(prompt)) return null;
    const dueDate = prompt.match(/\d{4}-\d{2}-\d{2}/)![0];
    return {
      title: "Разработка сайта",
      dueDate,
      tasks: [
        { title: "Собрать требования", dueDate: null, assigneeId: null },
        { title: "Подготовить макет", dueDate: null, assigneeId: null },
        { title: "Разработать сайт", dueDate, assigneeId: null },
      ],
    };
  }
}
