import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import { Param, SqlConnection, SqlDatabase } from "./sql-repository";
function bind(statement: string, params: Param[]) {
  const query = sql.empty();
  const parts = statement.split(/\$(\d+)/g);
  for (let i = 0; i < parts.length; i++)
    query.append(
      i % 2 === 0 ? sql.raw(parts[i]) : sql`${params[Number(parts[i]) - 1]}`,
    );
  return query;
}
export class PostgresDatabase implements SqlDatabase {
  private readonly pool: Pool;
  private readonly db;
  constructor(url: string) {
    this.pool = new Pool({ connectionString: url });
    this.db = drizzle(this.pool);
  }
  transaction<T>(work: (db: SqlConnection) => Promise<T>): Promise<T> {
    return this.db.transaction(async (tx) =>
      work({
        lockSuffix: " FOR UPDATE",
        query: async <R extends object>(
          statement: string,
          params: Param[] = [],
        ): Promise<R[]> =>
          (await tx.execute(bind(statement, params))).rows as R[],
      }),
    );
  }
  close() {
    return this.pool.end();
  }
}
