import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const apiDir = path.join(root, 'apps', 'api');
const webDir = path.join(root, 'apps', 'web');
const webPort = process.env.PORT || '3000';
const apiPort = '3001';

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is required. Add the Render Postgres internal URL to the service environment.');
  process.exit(1);
}

const publicOrigin = process.env.RENDER_EXTERNAL_URL || process.env.CORS_ORIGIN || '';
const corsOrigin = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  ...(publicOrigin ? publicOrigin.split(',') : []),
]
  .map((item) => item.trim())
  .filter(Boolean)
  .join(',');

function run(command, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      stdio: 'inherit',
      env: process.env,
      shell: true,
    });
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} ${args.join(' ')} exited with ${code}`));
    });
  });
}

console.log(`Starting SmartPark on web:${webPort} api:${apiPort}`);
await run('npx', ['prisma', 'migrate', 'deploy'], apiDir);
await run('npx', ['prisma', 'db', 'seed'], apiDir);

const api = spawn('node', ['dist/main.js'], {
  cwd: apiDir,
  stdio: 'inherit',
  env: {
    ...process.env,
    API_PORT: apiPort,
    CORS_ORIGIN: corsOrigin,
  },
});

const web = spawn('npx', ['next', 'start', '-H', '0.0.0.0', '-p', webPort], {
  cwd: webDir,
  stdio: 'inherit',
  env: process.env,
  shell: true,
});

function shutdown() {
  api.kill();
  web.kill();
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

for (const child of [api, web]) {
  child.on('exit', (code) => {
    if (code) {
      shutdown();
      process.exit(code);
    }
  });
}
