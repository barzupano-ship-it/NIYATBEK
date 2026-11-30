import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startPostgres } from './postgres.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const nodeHome = path.join(root, '.tools', 'node');
const pathEnv = `${nodeHome};${process.env.PATH ?? ''}`;
const apiDir = path.join(root, 'apps', 'api');
const webDir = path.join(root, 'apps', 'web');
const apiPort = 3001;
const webPort = 3000;

const env = {
  ...process.env,
  PATH: pathEnv,
  DATABASE_URL: process.env.DATABASE_URL ?? 'postgresql://smartpark:smartpark@127.0.0.1:5432/smartpark',
  JWT_SECRET: process.env.JWT_SECRET ?? 'smartpark-dev-jwt-secret-change-in-production',
  CORS_ORIGIN: 'http://127.0.0.1:3000,http://localhost:3000',
  API_PORT: String(apiPort),
};

const children = [];
let postgres;
let ownedPostgres = false;

function status(message) {
  console.log(`STATUS ${message}`);
}

function isPortOpen(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: '127.0.0.1' }, () => {
      socket.end();
      resolve(true);
    });
    socket.on('error', () => resolve(false));
    socket.setTimeout(700, () => {
      socket.destroy();
      resolve(false);
    });
  });
}

function run(command, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env, stdio: 'inherit', shell: true, windowsHide: true });
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} ${args.join(' ')} exited with ${code}`));
    });
  });
}

function start(command, args, cwd, extraEnv = {}) {
  const child = spawn(command, args, {
    cwd,
    env: { ...env, ...extraEnv },
    stdio: 'inherit',
    shell: true,
    windowsHide: true,
  });
  children.push(child);
  child.on('exit', (code) => {
    if (code) {
      console.error(`${command} exited with ${code}`);
      void shutdown(code);
    }
  });
  return child;
}

async function shutdown(code = 0) {
  for (const child of children) {
    if (!child.killed && child.pid) {
      if (process.platform === 'win32') {
        spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      } else {
        child.kill('SIGTERM');
      }
    }
  }
  if (ownedPostgres && postgres) {
    try {
      await postgres.stop();
    } catch (error) {
      console.error(error);
    }
  }
  process.exit(code);
}

process.on('SIGINT', () => void shutdown(0));
process.on('SIGTERM', () => void shutdown(0));

try {
  if (await isPortOpen(5432)) {
    status('База данных уже запущена');
  } else {
    status('Запуск базы данных…');
    postgres = await startPostgres();
    ownedPostgres = true;
  }

  status('Подготовка базы…');
  await run('npm', ['run', 'prisma:deploy', '-w', '@smartpark/api'], root);
  await run('npm', ['run', 'prisma:seed', '-w', '@smartpark/api'], root);

  if (!(await isPortOpen(apiPort))) {
    status('Запуск сервера…');
    const apiMain = path.join(apiDir, 'dist', 'main.js');
    if (!fs.existsSync(apiMain)) {
      await run('npm', ['run', 'build', '-w', '@smartpark/api'], root);
    }
    start('node', ['dist/main.js'], apiDir, { API_PORT: String(apiPort) });
  } else {
    status('Сервер уже запущен');
  }

  if (!(await isPortOpen(webPort))) {
    status('Открытие окна…');
    const nextBuild = path.join(webDir, '.next', 'BUILD_ID');
    if (fs.existsSync(nextBuild)) {
      start('npx', ['next', 'start', '-H', '127.0.0.1', '-p', String(webPort)], webDir);
    } else {
      start('npx', ['next', 'dev', '-H', '127.0.0.1', '-p', String(webPort)], webDir);
    }
  } else {
    status('Интерфейс уже запущен');
  }

  status('Запуск программы…');
  await new Promise(() => {});
} catch (error) {
  console.error(error);
  await shutdown(1);
}
