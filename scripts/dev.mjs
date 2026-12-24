import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { createServer } from 'vite';

const root = resolve(import.meta.dirname, '..');
const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';

const run = (cmd, args, env = {}) =>
  new Promise((res, rej) => {
    const child = spawn(cmd, args, {
      cwd: root,
      stdio: 'inherit',
      env: { ...process.env, ...env },
      shell: process.platform === 'win32',
    });
    child.on('exit', (code) =>
      code === 0 ? res() : rej(new Error(`${cmd} exited with ${code}`)),
    );
  });

await run(npmCmd, ['run', 'build:electron']);

const vite = await createServer({
  configFile: resolve(root, 'vite.config.ts'),
  root,
});
await vite.listen();
const devUrl = `http://localhost:${vite.config.server.port ?? 5179}`;
console.log(`BugShot Vite dev server ready at ${devUrl}`);

const electronBin = resolve(
  root,
  'node_modules',
  '.bin',
  process.platform === 'win32' ? 'electron.cmd' : 'electron',
);

const electronEnv = { ...process.env, VITE_DEV_SERVER_URL: devUrl };
delete electronEnv.ELECTRON_RUN_AS_NODE;

const electron = spawn(electronBin, ['.'], {
  cwd: root,
  stdio: 'inherit',
  env: electronEnv,
  shell: process.platform === 'win32',
});

electron.on('exit', async (code) => {
  await vite.close();
  process.exit(code ?? 0);
});
