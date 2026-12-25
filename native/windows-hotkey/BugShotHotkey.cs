using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Threading;

namespace BugShotHotkey
{
    internal sealed class HotkeyEntry
    {
        public string Id;
        public int ModMask;
        public int VkCode;
    }

    internal static class Program
    {
        private const int WH_KEYBOARD_LL = 13;
        private const int WM_KEYDOWN = 0x0100;
        private const int WM_KEYUP = 0x0101;
        private const int WM_SYSKEYDOWN = 0x0104;
        private const int WM_SYSKEYUP = 0x0105;
        private const int WM_QUIT = 0x0012;
        private const uint LLKHF_INJECTED = 0x00000010;

        private const int VK_SHIFT = 0x10;
        private const int VK_CONTROL = 0x11;
        private const int VK_MENU = 0x12;
        private const int VK_ESCAPE = 0x1B;
        private const int VK_SNAPSHOT = 0x2C;
        private const int VK_LWIN = 0x5B;
        private const int VK_RWIN = 0x5C;
        private const int VK_F1 = 0x70;
        private const int VK_F12 = 0x7B;
        private const int VK_LSHIFT = 0xA0;
        private const int VK_RSHIFT = 0xA1;
        private const int VK_LCONTROL = 0xA2;
        private const int VK_RCONTROL = 0xA3;
        private const int VK_LMENU = 0xA4;
        private const int VK_RMENU = 0xA5;
        private const ushort VK_MENU_MASK = 0xE8; // Unassigned VK used to suppress Start Menu on Win release

        private const int MOD_CTRL = 1;
        private const int MOD_ALT = 2;
        private const int MOD_SHIFT = 4;
        private const int MOD_WIN = 8;

        private const uint INPUT_KEYBOARD = 1;
        private const uint KEYEVENTF_KEYUP = 0x0002;

        private delegate IntPtr LowLevelKeyboardProc(int nCode, IntPtr wParam, IntPtr lParam);

        [StructLayout(LayoutKind.Sequential)]
        private struct KBDLLHOOKSTRUCT
        {
            public uint vkCode;
            public uint scanCode;
            public uint flags;
            public uint time;
            public UIntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct MSG
        {
            public IntPtr hwnd;
            public uint message;
            public UIntPtr wParam;
            public IntPtr lParam;
            public uint time;
            public int ptX;
            public int ptY;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct INPUT
        {
            public uint type;
            public INPUTUNION U;
        }

        [StructLayout(LayoutKind.Explicit)]
        private struct INPUTUNION
        {
            [FieldOffset(0)] public KEYBDINPUT ki;
            [FieldOffset(0)] public MOUSEINPUT mi;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct KEYBDINPUT
        {
            public ushort wVk;
            public ushort wScan;
            public uint dwFlags;
            public uint time;
            public UIntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct MOUSEINPUT
        {
            public int dx;
            public int dy;
            public uint mouseData;
            public uint dwFlags;
            public uint time;
            public UIntPtr dwExtraInfo;
        }

        [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
        private static extern IntPtr SetWindowsHookEx(int idHook, LowLevelKeyboardProc lpfn, IntPtr hMod, uint dwThreadId);

        [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool UnhookWindowsHookEx(IntPtr hhk);

        [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
        private static extern IntPtr CallNextHookEx(IntPtr hhk, int nCode, IntPtr wParam, IntPtr lParam);

        [DllImport("kernel32.dll", CharSet = CharSet.Auto, SetLastError = true)]
        private static extern IntPtr GetModuleHandle(string lpModuleName);

        [DllImport("kernel32.dll")]
        private static extern uint GetCurrentThreadId();

        [DllImport("user32.dll")]
        private static extern short GetAsyncKeyState(int vKey);

        [DllImport("user32.dll")]
        private static extern int GetMessage(out MSG lpMsg, IntPtr hWnd, uint wMsgFilterMin, uint wMsgFilterMax);

        [DllImport("user32.dll")]
        private static extern bool TranslateMessage(ref MSG lpMsg);

        [DllImport("user32.dll")]
        private static extern IntPtr DispatchMessage(ref MSG lpMsg);

        [DllImport("user32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool PostThreadMessage(uint threadId, uint msg, UIntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

        private static readonly object StateLock = new object();
        private static readonly List<HotkeyEntry> Hotkeys = new List<HotkeyEntry>();
        private static readonly BlockingCollection<string> OutQueue = new BlockingCollection<string>(256);

        private static LowLevelKeyboardProc _hookProcDelegate;
        private static IntPtr _hookHandle = IntPtr.Zero;
        private static uint _mainThreadId;
        private static volatile bool _isRecording;
        private static int _swallowedVk = -1;
        private static bool _suppressNextWinRelease;

        private static bool IsModifierVk(int vk)
        {
            return vk == VK_LCONTROL || vk == VK_RCONTROL || vk == VK_CONTROL ||
                   vk == VK_LSHIFT || vk == VK_RSHIFT || vk == VK_SHIFT ||
                   vk == VK_LMENU || vk == VK_RMENU || vk == VK_MENU ||
                   vk == VK_LWIN || vk == VK_RWIN;
        }

        private static bool IsDown(int vk)
        {
            return (GetAsyncKeyState(vk) & 0x8000) != 0;
        }

        private static int GetCurrentModifiers()
        {
            int mask = 0;
            if (IsDown(VK_LCONTROL) || IsDown(VK_RCONTROL)) mask |= MOD_CTRL;
            if (IsDown(VK_LMENU) || IsDown(VK_RMENU)) mask |= MOD_ALT;
            if (IsDown(VK_LSHIFT) || IsDown(VK_RSHIFT)) mask |= MOD_SHIFT;
            if (IsDown(VK_LWIN) || IsDown(VK_RWIN)) mask |= MOD_WIN;
            return mask;
        }

        private static void EmitLine(string line)
        {
            OutQueue.TryAdd(line);
        }

        private static void InjectMenuMaskKey()
        {
            var inputs = new INPUT[2];
            inputs[0].type = INPUT_KEYBOARD;
            inputs[0].U.ki.wVk = VK_MENU_MASK;
            inputs[0].U.ki.dwFlags = 0;
            inputs[0].U.ki.dwExtraInfo = new UIntPtr(0xB06507u);

            inputs[1].type = INPUT_KEYBOARD;
            inputs[1].U.ki.wVk = VK_MENU_MASK;
            inputs[1].U.ki.dwFlags = KEYEVENTF_KEYUP;
            inputs[1].U.ki.dwExtraInfo = new UIntPtr(0xB06507u);

            SendInput(2, inputs, Marshal.SizeOf(typeof(INPUT)));
        }

        private static IntPtr HookCallback(int nCode, IntPtr wParam, IntPtr lParam)
        {
            if (nCode >= 0)
            {
                int msg = wParam.ToInt32();
                KBDLLHOOKSTRUCT kb = (KBDLLHOOKSTRUCT)Marshal.PtrToStructure(lParam, typeof(KBDLLHOOKSTRUCT));

                // Ignore our own or other injected synthetic keystrokes
                if ((kb.flags & LLKHF_INJECTED) != 0)
                {
                    return CallNextHookEx(_hookHandle, nCode, wParam, lParam);
                }

                int vk = (int)kb.vkCode;
                bool isKeyDown = (msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN);
                bool isKeyUp = (msg == WM_KEYUP || msg == WM_SYSKEYUP);

                if (isKeyUp)
                {
                    if ((vk == VK_LWIN || vk == VK_RWIN) && _suppressNextWinRelease)
                    {
                        _suppressNextWinRelease = false;
                        InjectMenuMaskKey();
                        return CallNextHookEx(_hookHandle, nCode, wParam, lParam);
                    }

                    if (vk == _swallowedVk)
                    {
                        _swallowedVk = -1;
                        return (IntPtr)1;
                    }

                    return CallNextHookEx(_hookHandle, nCode, wParam, lParam);
                }

                if (isKeyDown && !IsModifierVk(vk))
                {
                    int mods = GetCurrentModifiers();

                    if (_isRecording)
                    {
                        if (vk == VK_ESCAPE && mods == 0)
                        {
                            _isRecording = false;
                            _swallowedVk = vk;
                            EmitLine("RECORD_CANCEL");
                            return (IntPtr)1;
                        }

                        bool standaloneAllowed = (vk == VK_SNAPSHOT) || (vk >= VK_F1 && vk <= VK_F12);
                        if (mods != 0 || standaloneAllowed)
                        {
                            _isRecording = false;
                            _swallowedVk = vk;
                            if ((mods & MOD_WIN) != 0)
                            {
                                _suppressNextWinRelease = true;
                                InjectMenuMaskKey();
                            }
                            EmitLine("RECORDED " + mods.ToString(CultureInfo.InvariantCulture) + " " + vk.ToString(CultureInfo.InvariantCulture));
                            return (IntPtr)1;
                        }
                    }

                    string matchedId = null;
                    lock (StateLock)
                    {
                        for (int i = 0; i < Hotkeys.Count; i++)
                        {
                            HotkeyEntry h = Hotkeys[i];
                            if (h.VkCode == vk && h.ModMask == mods)
                            {
                                matchedId = h.Id;
                                break;
                            }
                        }
                    }

                    if (matchedId != null)
                    {
                        // Swallow repeated keydowns while held without firing multiple times
                        if (_swallowedVk == vk)
                        {
                            return (IntPtr)1;
                        }

                        _swallowedVk = vk;
                        if ((mods & MOD_WIN) != 0)
                        {
                            _suppressNextWinRelease = true;
                            InjectMenuMaskKey();
                        }
                        EmitLine("TRIGGER " + matchedId);
                        return (IntPtr)1;
                    }
                }
            }

            return CallNextHookEx(_hookHandle, nCode, wParam, lParam);
        }

        private static void StartOutputThread()
        {
            var writer = new Thread(() =>
            {
                try
                {
                    foreach (string line in OutQueue.GetConsumingEnumerable())
                    {
                        Console.WriteLine(line);
                        Console.Out.Flush();
                    }
                }
                catch
                {
                    // Pipe closed; parent exited
                }
            });
            writer.IsBackground = true;
            writer.Start();
        }

        private static void StartStdinThread()
        {
            var reader = new Thread(() =>
            {
                try
                {
                    string line;
                    while ((line = Console.ReadLine()) != null)
                    {
                        string trimmed = line.Trim();
                        if (trimmed.Length == 0) continue;

                        if (trimmed == "QUIT")
                        {
                            break;
                        }
                        if (trimmed == "CLEAR")
                        {
                            lock (StateLock) Hotkeys.Clear();
                            continue;
                        }
                        if (trimmed == "RECORD_START")
                        {
                            _isRecording = true;
                            continue;
                        }
                        if (trimmed == "RECORD_STOP")
                        {
                            _isRecording = false;
                            continue;
                        }
                        if (trimmed.StartsWith("SET ", StringComparison.Ordinal))
                        {
                            string[] parts = trimmed.Split(' ');
                            if (parts.Length >= 4)
                            {
                                string id = parts[1];
                                int mods;
                                int vk;
                                if (int.TryParse(parts[2], NumberStyles.Integer, CultureInfo.InvariantCulture, out mods) &&
                                    int.TryParse(parts[3], NumberStyles.Integer, CultureInfo.InvariantCulture, out vk))
                                {
                                    lock (StateLock)
                                    {
                                        Hotkeys.RemoveAll(h => h.Id == id);
                                        Hotkeys.Add(new HotkeyEntry { Id = id, ModMask = mods, VkCode = vk });
                                    }
                                }
                            }
                        }
                    }
                }
                catch
                {
                    // Ignore pipe errors
                }
                finally
                {
                    PostThreadMessage(_mainThreadId, WM_QUIT, UIntPtr.Zero, IntPtr.Zero);
                }
            });
            reader.IsBackground = true;
            reader.Start();
        }

        private static void StartParentWatchdog(int parentPid)
        {
            if (parentPid <= 0) return;
            var watchdog = new Thread(() =>
            {
                try
                {
                    using (Process parent = Process.GetProcessById(parentPid))
                    {
                        parent.WaitForExit();
                    }
                }
                catch
                {
                    // Parent already exited
                }
                finally
                {
                    PostThreadMessage(_mainThreadId, WM_QUIT, UIntPtr.Zero, IntPtr.Zero);
                }
            });
            watchdog.IsBackground = true;
            watchdog.Start();
        }

        public static int Main(string[] args)
        {
            _mainThreadId = GetCurrentThreadId();
            int parentPid = 0;
            if (args.Length > 0)
            {
                int.TryParse(args[0], NumberStyles.Integer, CultureInfo.InvariantCulture, out parentPid);
            }

            StartOutputThread();
            StartStdinThread();
            StartParentWatchdog(parentPid);

            _hookProcDelegate = HookCallback;
            using (Process curProcess = Process.GetCurrentProcess())
            using (ProcessModule curModule = curProcess.MainModule)
            {
                IntPtr hMod = curModule != null ? GetModuleHandle(curModule.ModuleName) : IntPtr.Zero;
                _hookHandle = SetWindowsHookEx(WH_KEYBOARD_LL, _hookProcDelegate, hMod, 0);
            }

            if (_hookHandle == IntPtr.Zero)
            {
                int err = Marshal.GetLastWin32Error();
                EmitLine("ERROR SetWindowsHookEx failed: " + err.ToString(CultureInfo.InvariantCulture));
                OutQueue.CompleteAdding();
                Thread.Sleep(50);
                return 1;
            }

            EmitLine("READY");

            MSG msg;
            while (GetMessage(out msg, IntPtr.Zero, 0, 0) > 0)
            {
                TranslateMessage(ref msg);
                DispatchMessage(ref msg);
            }

            if (_hookHandle != IntPtr.Zero)
            {
                UnhookWindowsHookEx(_hookHandle);
                _hookHandle = IntPtr.Zero;
            }

            OutQueue.CompleteAdding();
            return 0;
        }
    }
}
