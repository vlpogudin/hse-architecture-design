import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Param, SqlConnection, SqlDatabase } from "./sql-repository";
export class SqliteDatabase implements SqlDatabase {
  readonly raw: DatabaseSync;
  private tail: Promise<unknown> = Promise.resolve();
  constructor(path = ":memory:") {
    this.raw = new DatabaseSync(path);
    this.raw.exec("PRAGMA foreign_keys=ON");
  }
  init() {
    this.raw.exec(
      readFileSync(resolve("src/infrastructure/schema.sql"), "utf8"),
    );
  }
  transaction<T>(work: (db: SqlConnection) => Promise<T>): Promise<T> {
    const run = this.tail.then(async () => {
      this.raw.exec("BEGIN IMMEDIATE");
      const db: SqlConnection = {
        lockSuffix: "",
        query: async <R extends object>(
          statement: string,
          params: Param[] = [],
        ) => {
          const stmt = this.raw.prepare(statement);
          const bindings = Object.fromEntries(
            params.map((v, i) => [`$${i + 1}`, v]),
          );
          return (
            /^SELECT\b/i.test(statement)
              ? stmt.all(bindings)
              : (stmt.run(bindings), [])
          ) as R[];
        },
      };
      try {
        const result = await work(db);
        this.raw.exec("COMMIT");
        return result;
      } catch (error) {
        this.raw.exec("ROLLBACK");
        throw error;
      }
    });
    this.tail = run.catch(() => undefined);
    return run;
  }
}
