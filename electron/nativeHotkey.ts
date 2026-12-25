import { app } from 'electron';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

export interface ParsedHotkey {
  modMask: number;
  vkCode: number;
}

const MOD_CTRL = 1;
const MOD_ALT = 2;
const MOD_SHIFT = 4;
const MOD_WIN = 8;

const NAMED_VK_MAP: Record<string, number> = {
  PRINTSCREEN: 0x2c,
  PRINT: 0x2c,
  SNAPSHOT: 0x2c,
  SPACE: 0x20,
  TAB: 0x09,
  RETURN: 0x0d,
  ENTER: 0x0d,
  BACKSPACE: 0x08,
  INSERT: 0x2d,
  DELETE: 0x2e,
  HOME: 0x24,
  END: 0x23,
  PAGEUP: 0x21,
  PAGEDOWN: 0x22,
  UP: 0x26,
  DOWN: 0x28,
  LEFT: 0x25,
  RIGHT: 0x27,
  F1: 0x70,
  F2: 0x71,
  F3: 0x72,
  F4: 0x73,
  F5: 0x74,
  F6: 0x75,
  F7: 0x76,
  F8: 0x77,
  F9: 0x78,
  F10: 0x79,
  F11: 0x7a,
  F12: 0x7b,
};

const VK_TO_KEY_NAME: Record<number, string> = {
  0x2c: 'PrintScreen',
  0x20: 'Space',
  0x09: 'Tab',
  0x2d: 'Insert',
  0x2e: 'Delete',
  0x24: 'Home',
  0x23: 'End',
  0x21: 'PageUp',
  0x22: 'PageDown',
  0x26: 'Up',
  0x28: 'Down',
  0x25: 'Left',
  0x27: 'Right',
};

for (let i = 1; i <= 12; i++) {
  VK_TO_KEY_NAME[0x6f + i] = `F${i}`;
}
for (let c = 65; c <= 90; c++) {
  VK_TO_KEY_NAME[c] = String.fromCharCode(c);
}
for (let d = 48; d <= 57; d++) {
  VK_TO_KEY_NAME[d] = String.fromCharCode(d);
}

export function acceleratorToWinHotkey(accelerator: string): ParsedHotkey | null {
  const trimmed = accelerator.trim();
  if (!trimmed) return null;

  const tokens = trimmed.split('+').map((t) => t.trim()).filter(Boolean);
  if (tokens.length === 0) return null;

  let modMask = 0;
  let keyToken: string | null = null;

  for (const raw of tokens) {
    const upper = raw.toUpperCase();
    if (upper === 'CONTROL' || upper === 'CTRL' || upper === 'COMMANDORCONTROL' || upper === 'CMDORCTRL') {
      modMask |= MOD_CTRL;
    } else if (upper === 'ALT' || upper === 'OPTION') {
      modMask |= MOD_ALT;
    } else if (upper === 'SHIFT') {
      modMask |= MOD_SHIFT;
    } else if (upper === 'SUPER' || upper === 'META' || upper === 'WIN' || upper === 'COMMAND' || upper === 'CMD') {
      modMask |= MOD_WIN;
    } else {
      keyToken = upper;
    }
  }

  if (!keyToken) return null;

  let vkCode: number | undefined = NAMED_VK_MAP[keyToken];
  if (vkCode === undefined && keyToken.length === 1) {
    const code = keyToken.charCodeAt(0);
    if ((code >= 65 && code <= 90) || (code >= 48 && code <= 57)) {
      vkCode = code;
    }
  }

  if (vkCode === undefined) return null;
  return { modMask, vkCode };
}

export function winHotkeyToAccelerator(modMask: number, vkCode: number): string | null {
  const keyName = VK_TO_KEY_NAME[vkCode];
  if (!keyName) return null;

  const parts: string[] = [];
  if (modMask & MOD_WIN) parts.push('Super');
  if (modMask & MOD_CTRL) parts.push('CommandOrControl');
  if (modMask & MOD_ALT) parts.push('Alt');
  if (modMask & MOD_SHIFT) parts.push('Shift');

  const standaloneAllowed = vkCode === 0x2c || (vkCode >= 0x70 && vkCode <= 0x7b);
  if (parts.length === 0 && !standaloneAllowed) return null;

  parts.push(keyName);
  return parts.join('+');
}

export type NativeHookStatus = 'inactive' | 'active' | 'unavailable';

interface NativeHotkeyCallbacks {
  onTrigger: (id: string) => void;
  onRecorded: (accelerator: string) => void;
  onRecordCancel: () => void;
  onStatusChange?: (status: NativeHookStatus) => void;
}

export class WindowsNativeHotkeyManager {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private status: NativeHookStatus = 'inactive';
  private stdoutBuffer = '';
  private activeHotkeys = new Map<string, ParsedHotkey>();
  private recording = false;
  private ready = false;
  private readonly callbacks: NativeHotkeyCallbacks;

  constructor(callbacks: NativeHotkeyCallbacks) {
    this.callbacks = callbacks;
  }

  private resolveHelperPath(): string | null {
    const candidates = [
      // Packaged app (extraResources)
      join(process.resourcesPath, 'bin', 'bugshot-hotkey.exe'),
      // Development / local build
      join(__dirname, 'bugshot-hotkey.exe'),
      join(app.getAppPath(), 'dist-electron', 'bugshot-hotkey.exe'),
    ];
    for (const candidate of candidates) {
      if (existsSync(candidate)) {
        return candidate;
      }
    }
    return null;
  }

  public getStatus(): NativeHookStatus {
    return this.status;
  }

  public isAvailable(): boolean {
    return process.platform === 'win32' && this.resolveHelperPath() !== null;
  }

  private setStatus(next: NativeHookStatus) {
    if (this.status === next) return;
    this.status = next;
    this.callbacks.onStatusChange?.(next);
  }

  private writeCommand(cmd: string) {
    if (!this.proc || this.proc.killed || !this.proc.stdin.writable) return;
    try {
      this.proc.stdin.write(`${cmd}\n`);
    } catch {
      // Ignore write errors if helper closed
    }
  }

  private flushStateToHelper() {
    if (!this.ready) return;
    this.writeCommand('CLEAR');
    for (const [id, hk] of this.activeHotkeys.entries()) {
      this.writeCommand(`SET ${id} ${hk.modMask} ${hk.vkCode}`);
    }
    if (this.recording) {
      this.writeCommand('RECORD_START');
    } else {
      this.writeCommand('RECORD_STOP');
    }
  }

  public ensureStarted(): boolean {
    if (process.platform !== 'win32') {
      this.setStatus('unavailable');
      return false;
    }
    if (this.proc && !this.proc.killed) {
      return true;
    }

    const helperPath = this.resolveHelperPath();
    if (!helperPath) {
      this.setStatus('unavailable');
      return false;
    }

    try {
      const child = spawn(helperPath, [String(process.pid)], {
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
      });

      this.proc = child;
      this.ready = false;
      this.stdoutBuffer = '';

      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk: string) => {
        this.stdoutBuffer += chunk;
        let idx = this.stdoutBuffer.indexOf('\n');
        while (idx !== -1) {
          const line = this.stdoutBuffer.slice(0, idx).trim();
          this.stdoutBuffer = this.stdoutBuffer.slice(idx + 1);
          this.handleLine(line);
          idx = this.stdoutBuffer.indexOf('\n');
        }
      });

      child.on('error', (err) => {
        console.warn('BugShot native hotkey helper failed to start:', err.message);
        if (this.proc === child) {
          this.proc = null;
          this.ready = false;
        }
        this.setStatus('unavailable');
      });

      child.on('exit', () => {
        if (this.proc === child) {
          this.proc = null;
          this.ready = false;
          if (this.status === 'active') {
            this.setStatus('inactive');
          }
        }
      });

      return true;
    } catch (err) {
      console.warn('Failed to spawn native hotkey helper:', err);
      this.setStatus('unavailable');
      return false;
    }
  }

  private handleLine(line: string) {
    if (!line) return;

    if (line === 'READY') {
      this.ready = true;
      this.setStatus('active');
      this.flushStateToHelper();
      return;
    }

    if (line.startsWith('ERROR ')) {
      console.warn('BugShot native hotkey helper error:', line);
      this.setStatus('unavailable');
      return;
    }

    if (line.startsWith('TRIGGER ')) {
      const id = line.slice('TRIGGER '.length).trim();
      if (id) {
        this.callbacks.onTrigger(id);
      }
      return;
    }

    if (line === 'RECORD_CANCEL') {
      this.recording = false;
      this.callbacks.onRecordCancel();
      return;
    }

    if (line.startsWith('RECORDED ')) {
      this.recording = false;
      const parts = line.split(' ');
      if (parts.length >= 3) {
        const mods = Number(parts[1]);
        const vk = Number(parts[2]);
        const acc = winHotkeyToAccelerator(mods, vk);
        if (acc) {
          this.callbacks.onRecorded(acc);
        }
      }
    }
  }

  public syncHotkeys(entries: Record<string, string>, enabled: boolean): Set<string> {
    this.activeHotkeys.clear();

    if (!enabled) {
      this.stop();
      return new Set();
    }

    const registeredIds = new Set<string>();
    for (const [id, acc] of Object.entries(entries)) {
      const parsed = acceleratorToWinHotkey(acc);
      if (parsed) {
        this.activeHotkeys.set(id, parsed);
        registeredIds.add(id);
      }
    }

    // Keep helper alive when enabled if there are hotkeys to intercept OR currently recording
    if (this.activeHotkeys.size === 0 && !this.recording) {
      this.stop();
      return new Set();
    }

    const started = this.ensureStarted();
    if (!started) {
      return new Set();
    }

    this.flushStateToHelper();
    return registeredIds;
  }

  public setRecording(active: boolean, hookEnabled: boolean): boolean {
    this.recording = active && hookEnabled;
    if (!hookEnabled) {
      return false;
    }
    if (this.recording) {
      const started = this.ensureStarted();
      if (!started) {
        this.recording = false;
        return false;
      }
      this.flushStateToHelper();
      return true;
    }
    if (this.proc && !this.proc.killed) {
      this.writeCommand('RECORD_STOP');
      if (this.activeHotkeys.size === 0) {
        this.stop();
      }
    }
    return true;
  }

  public stop() {
    this.recording = false;
    this.activeHotkeys.clear();
    if (this.proc && !this.proc.killed) {
      this.writeCommand('QUIT');
      const target = this.proc;
      setTimeout(() => {
        if (!target.killed) {
          try {
            target.kill();
          } catch {
            // Ignore
          }
        }
      }, 200);
    }
    this.proc = null;
    this.ready = false;
    this.setStatus('inactive');
  }
}
