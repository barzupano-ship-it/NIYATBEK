import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const databaseDir = path.join(root, 'data', 'pg');
const port = 5432;

export async function startPostgres() {
  fs.mkdirSync(databaseDir, { recursive: true });
  const postgres = new EmbeddedPostgres({
    databaseDir,
    user: 'smartpark',
    password: 'smartpark',
    port,
    persistent: true,
  });

  const marker = path.join(databaseDir, 'PG_VERSION');
  if (!fs.existsSync(marker)) {
    await postgres.initialise();
  }
  await postgres.start();
  try {
    await postgres.createDatabase('smartpark');
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!/already exists/i.test(message)) throw error;
  }
  console.log(`PostgreSQL listening on 127.0.0.1:${port}`);
  return {
    stop: async () => {
      await postgres.stop();
    },
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = await startPostgres();
  process.on('SIGINT', () => {
    void server.stop().then(() => process.exit(0));
  });
}
