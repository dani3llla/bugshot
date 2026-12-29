import { app } from 'electron';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { DEFAULT_SETTINGS, type BugShotSettings } from '../src/shared/types';

let cachedSettings: BugShotSettings | null = null;

export function getSettingsFilePath(): string {
  return join(app.getPath('userData'), 'settings.json');
}

export function mergeSettings(
  base: BugShotSettings,
  patch: Partial<BugShotSettings>,
): BugShotSettings {
  return {
    ...base,
    ...patch,
    shortcuts: {
      ...base.shortcuts,
      ...(patch.shortcuts ?? {}),
    },
    qaDefaults: {
      ...base.qaDefaults,
      ...(patch.qaDefaults ?? {}),
    },
  };
}

export function loadSettingsSync(): BugShotSettings {
  if (cachedSettings) return cachedSettings;
  const filePath = getSettingsFilePath();
  let loaded: BugShotSettings = mergeSettings(DEFAULT_SETTINGS, {});
  if (existsSync(filePath)) {
    try {
      const raw = JSON.parse(
        readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''),
      ) as Partial<BugShotSettings>;
      loaded = mergeSettings(DEFAULT_SETTINGS, raw);
    } catch {
      loaded = mergeSettings(DEFAULT_SETTINGS, {});
    }
  }
  if (app.isPackaged) {
    try {
      loaded.launchAtStartup = app.getLoginItemSettings().openAtLogin;
    } catch {
      // Keep persisted value if OS query fails
    }
  }
  cachedSettings = loaded;
  return loaded;
}

export async function saveSettings(
  patch: Partial<BugShotSettings>,
): Promise<BugShotSettings> {
  const current = loadSettingsSync();
  const next = mergeSettings(current, patch);
  const filePath = getSettingsFilePath();
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, JSON.stringify(next, null, 2), 'utf8');
  cachedSettings = next;
  return next;
}

export async function resetAllSettings(): Promise<BugShotSettings> {
  const next = mergeSettings(DEFAULT_SETTINGS, {});
  const filePath = getSettingsFilePath();
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, JSON.stringify(next, null, 2), 'utf8');
  cachedSettings = next;
  return next;
}
