import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startPostgres } from './postgres.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const nodeHome = path.join(root, '.tools', 'node');
const pathEnv = `${nodeHome};${process.env.PATH ?? ''}`;

function run(command, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      env: { ...process.env, PATH: pathEnv },
      stdio: 'inherit',
      shell: true,
    });
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} ${args.join(' ')} exited with ${code}`));
    });
  });
}

const children = [];

function start(command, args, cwd) {
  const child = spawn(command, args, {
    cwd,
    env: { ...process.env, PATH: pathEnv },
    stdio: 'inherit',
    shell: true,
  });
  children.push(child);
  return child;
}

let postgres;

async function shutdown() {
  for (const child of children) {
    if (!child.killed) child.kill();
  }
  if (postgres) await postgres.stop();
  process.exit(0);
}

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());

try {
  postgres = await startPostgres();
  const apiDir = path.join(root, 'apps', 'api');
  await run('npm', ['run', 'prisma:deploy', '-w', '@smartpark/api'], root);
  await run('npm', ['run', 'prisma:seed', '-w', '@smartpark/api'], root);
  start('npm', ['run', 'start:dev', '-w', '@smartpark/api'], root);
  start('npm', ['run', 'dev', '-w', '@smartpark/web'], root);
  void apiDir;
} catch (error) {
  console.error(error);
  if (postgres) await postgres.stop();
  process.exit(1);
}
