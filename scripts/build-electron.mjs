import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const outdir = resolve(root, 'dist-electron');
mkdirSync(outdir, { recursive: true });

function compileWindowsHotkeyHelper() {
  if (process.platform !== 'win32') return;
  const sourcePath = resolve(root, 'native/windows-hotkey/BugShotHotkey.cs');
  const outputExe = resolve(outdir, 'bugshot-hotkey.exe');
  if (!existsSync(sourcePath)) return;

  if (
    existsSync(outputExe) &&
    statSync(outputExe).mtimeMs >= statSync(sourcePath).mtimeMs
  ) {
    console.log('Native Windows hotkey helper is up to date -> dist-electron/bugshot-hotkey.exe');
    return;
  }

  const windir = process.env.WINDIR || 'C:\\Windows';
  const cscCandidates = [
    resolve(windir, 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'),
    resolve(windir, 'Microsoft.NET/Framework/v4.0.30319/csc.exe'),
  ];
  const cscPath = cscCandidates.find((p) => existsSync(p));
  if (!cscPath) {
    console.warn('Skipping bugshot-hotkey.exe build: .NET 4.x csc.exe not found.');
    return;
  }

  execFileSync(
    cscPath,
    [
      '/nologo',
      '/optimize+',
      '/target:winexe',
      '/platform:x64',
      `/out:${outputExe}`,
      sourcePath,
    ],
    { stdio: 'inherit' },
  );
  console.log('Built native Windows hotkey helper -> dist-electron/bugshot-hotkey.exe');
}

await Promise.all([
  build({
    entryPoints: [resolve(root, 'electron/main.ts')],
    outfile: resolve(outdir, 'main.cjs'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    external: ['electron', 'electron-updater'],
    sourcemap: true,
  }),
  build({
    entryPoints: [resolve(root, 'electron/preload.ts')],
    outfile: resolve(outdir, 'preload.cjs'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    external: ['electron', 'electron-updater'],
    sourcemap: true,
  }),
]);

compileWindowsHotkeyHelper();
console.log('Built Electron main & preload into dist-electron/');
