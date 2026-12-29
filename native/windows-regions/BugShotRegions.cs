using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows;
using System.Windows.Automation;

namespace BugShotRegions
{
    internal sealed class MonitorBox
    {
        public IntPtr Handle;
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
        public int WorkLeft;
        public int WorkTop;
        public int WorkRight;
        public int WorkBottom;
        public bool IsPrimary;
    }

    internal struct RectBox
    {
        public int X;
        public int Y;
        public int W;
        public int H;
    }

    internal sealed class WindowEntry
    {
        public int MonitorIndex;
        public RectBox Bounds;
        public List<RectBox> Panes = new List<RectBox>();
    }

    internal static class Program
    {
        private const int DWMWA_EXTENDED_FRAME_BOUNDS = 9;
        private const int DWMWA_CLOAKED = 14;
        private const int GWL_STYLE = -16;
        private const int GWL_EXSTYLE = -20;
        private const uint WS_CHILD = 0x40000000;
        private const uint WS_EX_TOOLWINDOW = 0x00000080;
        private const uint WS_EX_NOACTIVATE = 0x08000000;
        private const uint WS_EX_LAYERED = 0x00080000;
        private const uint LWA_ALPHA = 0x00000002;
        private const uint MONITORINFOF_PRIMARY = 0x00000001;
        private const uint MONITOR_DEFAULTTONEAREST = 2;

        // Minimum sizes in physical pixels to avoid twitchy small-element highlights
        private const int MIN_WINDOW_W = 150;
        private const int MIN_WINDOW_H = 90;
        private const int MIN_PANE_W = 220;
        private const int MIN_PANE_H = 140;
        private const int DISTINCT_THRESHOLD = 20;

        [StructLayout(LayoutKind.Sequential)]
        private struct RECT
        {
            public int Left;
            public int Top;
            public int Right;
            public int Bottom;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct POINT
        {
            public int X;
            public int Y;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Auto)]
        private struct MONITORINFO
        {
            public int cbSize;
            public RECT rcMonitor;
            public RECT rcWork;
            public uint dwFlags;
        }

        private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
        private delegate bool MonitorEnumProc(IntPtr hMonitor, IntPtr hdcMonitor, ref RECT lprcMonitor, IntPtr dwData);

        [DllImport("user32.dll")]
        private static extern IntPtr SetProcessDpiAwarenessContext(IntPtr value);

        [DllImport("user32.dll")]
        private static extern bool EnumDisplayMonitors(IntPtr hdc, IntPtr lprcClip, MonitorEnumProc lpfnEnum, IntPtr dwData);

        [DllImport("user32.dll", CharSet = CharSet.Auto)]
        private static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFO lpmi);

        [DllImport("user32.dll")]
        private static extern IntPtr MonitorFromRect(ref RECT lprc, uint dwFlags);

        [DllImport("user32.dll")]
        private static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

        [DllImport("user32.dll")]
        private static extern bool EnumChildWindows(IntPtr hWndParent, EnumWindowsProc lpEnumFunc, IntPtr lParam);

        [DllImport("user32.dll")]
        private static extern bool IsWindowVisible(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern bool IsIconic(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

        [DllImport("user32.dll")]
        private static extern bool GetClientRect(IntPtr hWnd, out RECT lpRect);

        [DllImport("user32.dll")]
        private static extern bool ClientToScreen(IntPtr hWnd, ref POINT lpPoint);

        [DllImport("user32.dll", EntryPoint = "GetWindowLongPtr", SetLastError = true)]
        private static extern IntPtr GetWindowLongPtr(IntPtr hWnd, int nIndex);

        [DllImport("user32.dll")]
        private static extern bool GetLayeredWindowAttributes(IntPtr hwnd, out uint pcrKey, out byte pbAlpha, out uint pdwFlags);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

        [DllImport("user32.dll")]
        private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

        [DllImport("dwmapi.dll")]
        private static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out RECT pvAttribute, int cbAttribute);

        [DllImport("dwmapi.dll")]
        private static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);

        private static readonly HashSet<string> IgnoredClasses = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "Progman",
            "WorkerW",
            "Shell_TrayWnd",
            "Shell_SecondaryTrayWnd",
            "Windows.UI.Core.CoreWindow",
            "ForegroundStaging",
            "ApplicationManager_DesktopShellWindow",
            "MultitaskingViewFrame",
            "EdgeUiInputTopWndClass",
            "NativeHWNDHost",
            "Ghost",
            "tooltips_class32"
        };

        private static bool TryGetExtendedBounds(IntPtr hWnd, out RECT rect)
        {
            if (DwmGetWindowAttribute(hWnd, DWMWA_EXTENDED_FRAME_BOUNDS, out rect, Marshal.SizeOf(typeof(RECT))) == 0)
            {
                if (rect.Right > rect.Left && rect.Bottom > rect.Top)
                    return true;
            }
            return GetWindowRect(hWnd, out rect) && rect.Right > rect.Left && rect.Bottom > rect.Top;
        }

        private static bool IsCloaked(IntPtr hWnd)
        {
            int cloaked;
            if (DwmGetWindowAttribute(hWnd, DWMWA_CLOAKED, out cloaked, Marshal.SizeOf(typeof(int))) == 0)
            {
                return cloaked != 0;
            }
            return false;
        }

        private static string GetWinClass(IntPtr hWnd)
        {
            var sb = new StringBuilder(128);
            GetClassName(hWnd, sb, sb.Capacity);
            return sb.ToString();
        }

        private static string GetWinTitle(IntPtr hWnd)
        {
            var sb = new StringBuilder(128);
            GetWindowText(hWnd, sb, sb.Capacity);
            return sb.ToString();
        }

        private static bool ClipToMonitor(RECT r, MonitorBox m, out RectBox result)
        {
            int left = Math.Max(r.Left, m.Left);
            int top = Math.Max(r.Top, m.Top);
            int right = Math.Min(r.Right, m.Right);
            int bottom = Math.Min(r.Bottom, m.Bottom);
            int w = right - left;
            int h = bottom - top;
            result = new RectBox { X = left - m.Left, Y = top - m.Top, W = w, H = h };
            return w > 0 && h > 0;
        }

        private static bool IsSimilar(RectBox a, RectBox b, int tol)
        {
            return Math.Abs(a.X - b.X) <= tol &&
                   Math.Abs(a.Y - b.Y) <= tol &&
                   Math.Abs(a.W - b.W) <= tol &&
                   Math.Abs(a.H - b.H) <= tol;
        }

        private static void TryAddPane(List<RectBox> panes, RectBox parentBounds, RectBox candidate)
        {
            if (candidate.W < MIN_PANE_W || candidate.H < MIN_PANE_H) return;
            long parentArea = (long)parentBounds.W * parentBounds.H;
            long candArea = (long)candidate.W * candidate.H;
            // Must be a major structural pane (at least 14% of window area) and clearly distinct from window frame
            if (parentArea <= 0 || candArea * 100 < parentArea * 14) return;
            if (IsSimilar(candidate, parentBounds, DISTINCT_THRESHOLD)) return;

            for (int i = 0; i < panes.Count; i++)
            {
                if (IsSimilar(panes[i], candidate, 16)) return;
            }
            panes.Add(candidate);
        }

        private static void CollectUiaMajorPanes(
            IntPtr hWnd,
            RectBox parentBounds,
            MonitorBox mon,
            List<RectBox> panes,
            Stopwatch budget)
        {
            if (budget.ElapsedMilliseconds > 110 || panes.Count >= 5) return;
            try
            {
                AutomationElement root = AutomationElement.FromHandle(hWnd);
                if (root == null) return;
                if (!budget.IsRunning) budget.Start();

                TreeWalker walker = TreeWalker.ControlViewWalker;
                var queue = new Queue<KeyValuePair<AutomationElement, int>>();
                queue.Enqueue(new KeyValuePair<AutomationElement, int>(root, 0));
                int visited = 0;

                while (queue.Count > 0 && visited < 72 && budget.ElapsedMilliseconds <= 110 && panes.Count < 5)
                {
                    var item = queue.Dequeue();
                    AutomationElement el = item.Key;
                    int depth = item.Value;
                    if (depth >= 7) continue;

                    AutomationElement child = null;
                    try
                    {
                        child = walker.GetFirstChild(el);
                    }
                    catch
                    {
                        continue;
                    }

                    int siblings = 0;
                    while (child != null && siblings < 16 && visited < 72 && budget.ElapsedMilliseconds <= 110)
                    {
                        siblings++;
                        visited++;
                        try
                        {
                            ControlType ct = child.Current.ControlType;
                            bool isDocument = (ct == ControlType.Document);
                            bool isContainer = (ct == ControlType.Pane || ct == ControlType.Group || ct == ControlType.Custom || ct == ControlType.Window);

                            if (isDocument || isContainer)
                            {
                                Rect br = child.Current.BoundingRectangle;
                                if (!br.IsEmpty && !double.IsInfinity(br.Width) && !double.IsInfinity(br.Height) &&
                                    br.Width >= MIN_PANE_W && br.Height >= MIN_PANE_H)
                                {
                                    RECT rr = new RECT
                                    {
                                        Left = (int)Math.Round(br.Left),
                                        Top = (int)Math.Round(br.Top),
                                        Right = (int)Math.Round(br.Right),
                                        Bottom = (int)Math.Round(br.Bottom)
                                    };
                                    RectBox clipped;
                                    if (ClipToMonitor(rr, mon, out clipped))
                                    {
                                        // Add Document viewports (webpage/PWA content) or top-level major split panes
                                        if (isDocument || depth <= 2)
                                        {
                                            TryAddPane(panes, parentBounds, clipped);
                                        }
                                    }

                                    // Descend through wrapper panes to locate Document, NEVER inside Document itself
                                    if (!isDocument && depth + 1 < 7)
                                    {
                                        queue.Enqueue(new KeyValuePair<AutomationElement, int>(child, depth + 1));
                                    }
                                }
                            }
                        }
                        catch
                        {
                            // Ignore transient UIA errors
                        }

                        try
                        {
                            child = walker.GetNextSibling(child);
                        }
                        catch
                        {
                            break;
                        }
                    }
                }
            }
            catch
            {
                // UIA optional; never fail region detection
            }
        }

        private static List<RectBox> CollectMajorPanes(
            IntPtr hWnd,
            RectBox parentBounds,
            MonitorBox mon,
            bool allowUia,
            Stopwatch budget)
        {
            var panes = new List<RectBox>();

            // 1. Client area (cleanly excludes native titlebar/borders)
            RECT client;
            if (GetClientRect(hWnd, out client) && client.Right > 0 && client.Bottom > 0)
            {
                POINT pt = new POINT { X = 0, Y = 0 };
                if (ClientToScreen(hWnd, ref pt))
                {
                    RECT screenClient = new RECT
                    {
                        Left = pt.X,
                        Top = pt.Y,
                        Right = pt.X + client.Right,
                        Bottom = pt.Y + client.Bottom
                    };
                    RectBox clipped;
                    if (ClipToMonitor(screenClient, mon, out clipped))
                    {
                        TryAddPane(panes, parentBounds, clipped);
                    }
                }
            }

            // 2. Major structural Win32 child panels
            int visited = 0;
            EnumChildWindows(hWnd, (child, lp) =>
            {
                if (++visited > 64) return false;
                if (!IsWindowVisible(child)) return true;

                RECT cr;
                if (!GetWindowRect(child, out cr)) return true;
                RectBox clipped;
                if (!ClipToMonitor(cr, mon, out clipped)) return true;

                TryAddPane(panes, parentBounds, clipped);
                return panes.Count < 4;
            }, IntPtr.Zero);

            // 3. Shallow UIA probe (only on frontmost windows) for browser/Electron Document viewports
            if (allowUia)
            {
                CollectUiaMajorPanes(hWnd, parentBounds, mon, panes, budget);
            }

            // Sort smallest-to-largest so specific large content pane is prioritized over full window
            panes.Sort((a, b) => ((long)a.W * a.H).CompareTo((long)b.W * b.H));
            return panes;
        }

        public static int Main(string[] args)
        {
            try
            {
                // Per-Monitor DPI Aware V2 (-4) for pixel-perfect multi-DPI coordinates
                SetProcessDpiAwarenessContext(new IntPtr(-4));
            }
            catch
            {
                // Fallback on older Windows versions
            }

            uint excludePid = 0;
            if (args.Length > 0)
            {
                uint.TryParse(args[0], NumberStyles.Integer, CultureInfo.InvariantCulture, out excludePid);
            }

            var monitors = new List<MonitorBox>();
            EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (IntPtr hMon, IntPtr hdc, ref RECT r, IntPtr data) =>
            {
                MONITORINFO mi = new MONITORINFO();
                mi.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
                if (GetMonitorInfo(hMon, ref mi))
                {
                    monitors.Add(new MonitorBox
                    {
                        Handle = hMon,
                        Left = mi.rcMonitor.Left,
                        Top = mi.rcMonitor.Top,
                        Right = mi.rcMonitor.Right,
                        Bottom = mi.rcMonitor.Bottom,
                        WorkLeft = mi.rcWork.Left,
                        WorkTop = mi.rcWork.Top,
                        WorkRight = mi.rcWork.Right,
                        WorkBottom = mi.rcWork.Bottom,
                        IsPrimary = (mi.dwFlags & MONITORINFOF_PRIMARY) != 0
                    });
                }
                return true;
            }, IntPtr.Zero);

            // Sort deterministically: primary first, then left-to-right, top-to-bottom (matches Electron capture.ts)
            monitors.Sort((a, b) =>
            {
                if (a.IsPrimary != b.IsPrimary) return a.IsPrimary ? -1 : 1;
                if (a.Left != b.Left) return a.Left.CompareTo(b.Left);
                return a.Top.CompareTo(b.Top);
            });

            var windows = new List<WindowEntry>();
            var uiaBudget = new Stopwatch();
            var perMonitorWindowCount = new int[monitors.Count];

            EnumWindows((hWnd, lp) =>
            {
                if (!IsWindowVisible(hWnd) || IsIconic(hWnd) || IsCloaked(hWnd)) return true;

                uint pid;
                GetWindowThreadProcessId(hWnd, out pid);
                if (excludePid != 0 && pid == excludePid) return true;

                long style = GetWindowLongPtr(hWnd, GWL_STYLE).ToInt64();
                if ((style & WS_CHILD) != 0) return true;

                long exStyle = GetWindowLongPtr(hWnd, GWL_EXSTYLE).ToInt64();
                if ((exStyle & WS_EX_TOOLWINDOW) != 0) return true;
                if ((exStyle & WS_EX_NOACTIVATE) != 0) return true;

                if ((exStyle & WS_EX_LAYERED) != 0)
                {
                    uint key;
                    byte alpha;
                    uint flags;
                    if (GetLayeredWindowAttributes(hWnd, out key, out alpha, out flags) &&
                        (flags & LWA_ALPHA) != 0 && alpha < 16)
                    {
                        return true;
                    }
                }

                string cls = GetWinClass(hWnd);
                if (IgnoredClasses.Contains(cls)) return true;

                string title = GetWinTitle(hWnd);
                if (title == "BugShot" || title == "BugShot — Captura") return true;

                RECT wr;
                if (!TryGetExtendedBounds(hWnd, out wr)) return true;

                int rawW = wr.Right - wr.Left;
                int rawH = wr.Bottom - wr.Top;
                if (rawW < MIN_WINDOW_W || rawH < MIN_WINDOW_H) return true;

                // Match against every monitor this window significantly overlaps
                for (int mi = 0; mi < monitors.Count; mi++)
                {
                    MonitorBox mon = monitors[mi];
                    RectBox clipped;
                    if (!ClipToMonitor(wr, mon, out clipped)) continue;
                    if (clipped.W < MIN_WINDOW_W || clipped.H < MIN_WINDOW_H) continue;

                    bool allowUia = perMonitorWindowCount[mi] < 3;
                    perMonitorWindowCount[mi]++;
                    var entry = new WindowEntry
                    {
                        MonitorIndex = mi,
                        Bounds = clipped,
                        Panes = CollectMajorPanes(hWnd, clipped, mon, allowUia, uiaBudget)
                    };
                    windows.Add(entry);
                }

                return windows.Count < 48;
            }, IntPtr.Zero);

            // Emit compact JSON on stdout
            var sb = new StringBuilder(4096);
            sb.Append("{\"monitors\":[");
            for (int i = 0; i < monitors.Count; i++)
            {
                if (i > 0) sb.Append(',');
                MonitorBox m = monitors[i];
                int mw = m.Right - m.Left;
                int mh = m.Bottom - m.Top;
                int wx = m.WorkLeft - m.Left;
                int wy = m.WorkTop - m.Top;
                int ww = m.WorkRight - m.WorkLeft;
                int wh = m.WorkBottom - m.WorkTop;
                sb.Append("{\"isPrimary\":").Append(m.IsPrimary ? "true" : "false")
                  .Append(",\"width\":").Append(mw)
                  .Append(",\"height\":").Append(mh)
                  .Append(",\"work\":{\"x\":").Append(wx)
                  .Append(",\"y\":").Append(wy)
                  .Append(",\"width\":").Append(ww)
                  .Append(",\"height\":").Append(wh)
                  .Append("},\"windows\":[");

                bool firstWin = true;
                for (int j = 0; j < windows.Count; j++)
                {
                    if (windows[j].MonitorIndex != i) continue;
                    if (!firstWin) sb.Append(',');
                    firstWin = false;
                    WindowEntry we = windows[j];
                    sb.Append("{\"b\":{\"x\":").Append(we.Bounds.X)
                      .Append(",\"y\":").Append(we.Bounds.Y)
                      .Append(",\"width\":").Append(we.Bounds.W)
                      .Append(",\"height\":").Append(we.Bounds.H)
                      .Append("},\"p\":[");
                    for (int k = 0; k < we.Panes.Count; k++)
                    {
                        if (k > 0) sb.Append(',');
                        RectBox p = we.Panes[k];
                        sb.Append("{\"x\":").Append(p.X)
                          .Append(",\"y\":").Append(p.Y)
                          .Append(",\"width\":").Append(p.W)
                          .Append(",\"height\":").Append(p.H)
                          .Append('}');
                    }
                    sb.Append("]}");
                }
                sb.Append("]}");
            }
            sb.Append("]}");

            Console.WriteLine(sb.ToString());
            return 0;
        }
    }
}
