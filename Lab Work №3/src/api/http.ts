import { createServer, IncomingMessage, ServerResponse } from "node:http";
import { AiApplicationService } from "../application/ai-service";
import { RuleError, requireRule, Scope } from "../domain/plan";
export type SessionReader = (id: string) => Promise<Scope | null>;
async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += bytes.length;
    requireRule(size <= 64000, 413, "BODY_TOO_LARGE");
    chunks.push(bytes);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new RuleError(400, "INVALID_JSON");
  }
}
function reply(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}
export function createApi(
  service: AiApplicationService,
  session: SessionReader,
) {
  return createServer(async (req, res) => {
    try {
      const token =
        (req.headers.cookie ?? "").match(/(?:^|;\s*)sid=([^;]+)/)?.[1] ?? "";
      const scope = await session(token);
      requireRule(scope, 401, "UNAUTHENTICATED");
      const path = new URL(req.url ?? "/", "http://localhost").pathname;
      if (req.method === "POST" && path === "/ai/drafts")
        return reply(
          res,
          202,
          await service.request(scope, await readBody(req)),
        );
      const match = path.match(
        /^\/ai\/drafts\/([a-f0-9-]+)(?:\/(confirm|reject))?$/,
      );
      requireRule(match, 404, "NOT_FOUND");
      const [, id, action] = match;
      if (req.method === "GET" && !action)
        return reply(res, 200, await service.get(scope, id));
      if (req.method === "PATCH" && !action) {
        const body = (await readBody(req)) as {
          version?: unknown;
          plan?: unknown;
        } | null;
        return reply(
          res,
          200,
          await service.edit(scope, id, body?.version, body?.plan),
        );
      }
      if (req.method === "POST" && action) {
        const body = (await readBody(req)) as { version?: unknown } | null;
        return reply(
          res,
          200,
          await (action === "confirm"
            ? service.confirm(scope, id, body?.version)
            : service.reject(scope, id, body?.version)),
        );
      }
      return reply(res, 405, { error: "METHOD_NOT_ALLOWED" });
    } catch (error) {
      reply(res, error instanceof RuleError ? error.status : 500, {
        error: error instanceof RuleError ? error.code : "INTERNAL_ERROR",
      });
    }
  });
}
