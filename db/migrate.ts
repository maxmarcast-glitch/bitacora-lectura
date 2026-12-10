// Aplica los .sql pendientes de db/migrations, cada uno en su transacción.
// Uso: npm run db:migrate -- --dev    → DATABASE_URL_DEV de .env.local (rama dev de Neon)
//      npm run db:migrate -- --main   → DATABASE_URL de .env.production.local (rama main, producción)
// Sin --dev ni --main no hace nada: el destino siempre se elige a mano.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from '@neondatabase/serverless';
import { loadEnv } from 'vite';

const dev = process.argv.includes('--dev');
const main = process.argv.includes('--main');
if (dev === main) {
  console.error('Indicá el destino: --dev (rama dev) o --main (producción).');
  process.exit(1);
}
const variable = dev ? 'DATABASE_URL_DEV' : 'DATABASE_URL';
const env = { ...loadEnv(dev ? 'development' : 'production', process.cwd(), ''), ...process.env };
const url = env[variable];
if (!url) {
  console.error(`Falta ${variable}.`);
  process.exit(1);
}
// Solo el host: nunca el usuario ni la contraseña.
console.log(`Destino: ${dev ? 'dev' : 'MAIN'} (${new URL(url).host})`);

const carpeta = join(import.meta.dirname, 'migrations');
const archivos = readdirSync(carpeta).filter((f) => f.endsWith('.sql')).sort();

// Clave fija para el advisory lock: dos corridas a la vez no aplican la misma migración dos veces.
const CANDADO = 7_310_042;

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

  let cuantas = 0;
  for (const archivo of pendientes) {
    const sql = readFileSync(join(carpeta, archivo), 'utf8');
    try {
      await db.query('begin');
      // Lock de transacción (sirve también a través del pooler) y nueva lectura bajo el lock.
      await db.query('select pg_advisory_xact_lock($1)', [CANDADO]);
      const ya = await db.query('select 1 from public.schema_migrations where nombre = $1', [archivo]);
      if (ya.rows.length) {
        await db.query('rollback');
        continue;
      }
      await db.query(sql);
      await db.query('insert into public.schema_migrations (nombre) values ($1)', [archivo]);
      await db.query('commit');
      cuantas++;
      console.log(`aplicada ${archivo}`);
    } catch (e) {
      await db.query('rollback');
      throw new Error(`${archivo}: ${(e as Error).message}`);
    }
  }

  if (cuantas > 0) {
    console.log(`${cuantas} migración(es) aplicada(s) en ${variable}.`);
    // En Neon `notify pgrst` no tiene efecto: la caché se refresca desde la consola o la API de Neon.
    console.log('Refrescá la caché de esquema de la Data API de esta rama antes de usarla.');
  } else {
    console.log('Nada pendiente.');
  }
} finally {
  await db.end();
}
