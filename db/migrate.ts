// Aplica los .sql pendientes de db/migrations, cada uno en su transacción.
// Uso: npm run db:migrate            → DATABASE_URL
//      npm run db:migrate -- --dev   → DATABASE_URL_DEV (rama dev de Neon)
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from '@neondatabase/serverless';
import { loadEnv } from 'vite';

const dev = process.argv.includes('--dev');
const variable = dev ? 'DATABASE_URL_DEV' : 'DATABASE_URL';
const env = { ...loadEnv('development', process.cwd(), ''), ...process.env };
const url = env[variable];
if (!url) {
  console.error(`Falta ${variable}.`);
  process.exit(1);
}

const carpeta = join(import.meta.dirname, 'migrations');
const archivos = readdirSync(carpeta).filter((f) => f.endsWith('.sql')).sort();

const db = new Client(url);
await db.connect();
try {
  // La tabla queda en public con RLS y sin permisos: la Data API no la expone.
  await db.query(`
    create table if not exists public.schema_migrations (
      nombre text primary key,
      aplicada timestamptz not null default now()
    );
    alter table public.schema_migrations enable row level security;`);
  const { rows } = await db.query<{ nombre: string }>('select nombre from public.schema_migrations');
  const aplicadas = new Set(rows.map((r) => r.nombre));
  const pendientes = archivos.filter((f) => !aplicadas.has(f));

  for (const archivo of pendientes) {
    const sql = readFileSync(join(carpeta, archivo), 'utf8');
    try {
      await db.query('begin');
      await db.query(sql);
      await db.query('insert into public.schema_migrations (nombre) values ($1)', [archivo]);
      await db.query('commit');
      console.log(`aplicada ${archivo}`);
    } catch (e) {
      await db.query('rollback');
      throw new Error(`${archivo}: ${(e as Error).message}`);
    }
  }

  if (pendientes.length > 0) await db.query(`notify pgrst, 'reload schema'`);
  console.log(pendientes.length ? `${pendientes.length} migración(es) aplicada(s) en ${variable}.` : 'Nada pendiente.');
} finally {
  await db.end();
}
