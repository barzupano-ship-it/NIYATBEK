import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const child = spawn(
  'powershell.exe',
  ['-STA', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(root, 'scripts', 'desktop-app.ps1')],
  { cwd: root, stdio: 'inherit', windowsHide: false },
);
child.on('exit', (code) => process.exit(code ?? 0));
