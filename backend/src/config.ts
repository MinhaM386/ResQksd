import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  HOST: z.string().default('127.0.0.1'),
  DATABASE_URL: z.string().url().refine((value) => {
    const u = new URL(value);
    return ['postgres:', 'postgresql:'].includes(u.protocol) && u.username === 'resqksd_backend_login' && !u.password;
  }, 'DATABASE_URL must use the restricted backend login without an embedded password'),
  PGPASSFILE: z.string().min(1),
  CORS_ORIGINS: z.string().min(1).refine(value => value.split(',').every(item => {
    try { const u=new URL(item.trim()); return ['http:','https:'].includes(u.protocol) && u.origin===item.trim(); }
    catch { return false; }
  }), 'CORS_ORIGINS must contain explicit HTTP(S) origins'),
  JWT_ACCESS_SECRET: z.string().min(32).refine(v => !v.startsWith('REPLACE_')),
  JWT_REFRESH_SECRET: z.string().min(32).refine(v => !v.startsWith('REPLACE_')),
  TRUST_PROXY: z.enum(['true', 'false']).default('false'),
}).refine(v => v.JWT_ACCESS_SECRET !== v.JWT_REFRESH_SECRET, { message: 'JWT secrets must differ' });

export type AppConfig = z.infer<typeof schema>;
export function readConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const result = schema.safeParse(env);
  if (!result.success) throw new Error(`Invalid configuration: ${result.error.issues.map(i => i.path.join('.')).join(', ')}`);
  return result.data;
}
