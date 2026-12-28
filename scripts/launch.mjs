import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(import.meta.url);
const root = resolve(import.meta.dirname, '..');
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

// Resolve electron.exe directly (avoids Node 24 DEP0190 warning from shell: true)
const electronBin = require('electron');

const child = spawn(String(electronBin), ['.'], {
  cwd: root,
  stdio: 'inherit',
  env,
  shell: false,
});

child.on('exit', (code) => {
  process.exit(code ?? 0);
});
