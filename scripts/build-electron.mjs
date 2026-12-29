import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const outdir = resolve(root, 'dist-electron');
mkdirSync(outdir, { recursive: true });

function compileCSharpHelper(sourceRel, outputName, extraRefs = []) {
  if (process.platform !== 'win32') return;
  const sourcePath = resolve(root, sourceRel);
  const outputExe = resolve(outdir, outputName);
  if (!existsSync(sourcePath)) return;

  if (
    existsSync(outputExe) &&
    statSync(outputExe).mtimeMs >= statSync(sourcePath).mtimeMs
  ) {
    console.log(`Native Windows helper is up to date -> dist-electron/${outputName}`);
    return;
  }

  const windir = process.env.WINDIR || 'C:\\Windows';
  const frameworkDirs = [
    resolve(windir, 'Microsoft.NET/Framework64/v4.0.30319'),
    resolve(windir, 'Microsoft.NET/Framework/v4.0.30319'),
  ];
  const frameworkDir = frameworkDirs.find((dir) => existsSync(resolve(dir, 'csc.exe')));
  if (!frameworkDir) {
    console.warn(`Skipping ${outputName} build: .NET 4.x csc.exe not found.`);
    return;
  }
  const cscPath = resolve(frameworkDir, 'csc.exe');

  const refArgs = extraRefs
    .map((rel) => resolve(frameworkDir, rel))
    .filter((p) => existsSync(p))
    .map((p) => `/r:${p}`);

  execFileSync(
    cscPath,
    [
      '/nologo',
      '/optimize+',
      '/target:winexe',
      '/platform:x64',
      ...refArgs,
      `/out:${outputExe}`,
      sourcePath,
    ],
    { stdio: 'inherit' },
  );
  console.log(`Built native Windows helper -> dist-electron/${outputName}`);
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

compileCSharpHelper('native/windows-hotkey/BugShotHotkey.cs', 'bugshot-hotkey.exe');
compileCSharpHelper('native/windows-regions/BugShotRegions.cs', 'bugshot-regions.exe', [
  'WPF/UIAutomationClient.dll',
  'WPF/UIAutomationTypes.dll',
  'WPF/WindowsBase.dll',
]);
console.log('Built Electron main & preload into dist-electron/');
