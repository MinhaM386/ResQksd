import { Global, Injectable, Module, OnModuleDestroy } from '@nestjs/common';
import { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';
import { readConfig } from './config';

@Injectable()
export class Database implements OnModuleDestroy {
  readonly pool: Pool;
  constructor() {
    const config = readConfig();
    // node-postgres obtains the password through PGPASSFILE; no ORM sync.
    this.pool = new Pool({ connectionString: config.DATABASE_URL, max: 10, connectionTimeoutMillis: 5000, idleTimeoutMillis: 30000 });
  }
  private async connect(): Promise<PoolClient> {
    const client=await this.pool.connect();
    try {
      const result=await client.query<{ safe:boolean }>(`SELECT current_user='resqksd_backend_login'
        AND NOT r.rolsuper AND NOT r.rolbypassrls
        AND NOT has_schema_privilege(current_user,'ingest','USAGE')
        AND NOT has_schema_privilege(current_user,'secure','USAGE')
        AND NOT EXISTS (SELECT 1 FROM pg_namespace n WHERE n.nspname IN ('iam','ingest','secure','core','ref','asset','relief') AND n.nspowner=r.oid) AS safe
        FROM pg_roles r WHERE r.rolname=current_user`);
      if (!result.rows[0]?.safe) throw new Error('Unsafe database identity');
      return client;
    } catch (error) { client.release(); throw error; }
  }
  async query<T extends QueryResultRow = QueryResultRow>(sql: string, params: unknown[] = []): Promise<QueryResult<T>> {
    const client=await this.connect();
    try { return await client.query<T>(sql,params); } finally { client.release(); }
  }
  async transaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.connect();
    try { await client.query('BEGIN'); const result = await fn(client); await client.query('COMMIT'); return result; }
    catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
  }
  async onModuleDestroy(): Promise<void> { await this.pool.end(); }
}
@Global()
@Module({ providers: [Database], exports: [Database] })
export class DatabaseModule {}
