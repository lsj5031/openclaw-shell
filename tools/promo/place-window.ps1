# Puts the OpenClaw Shell demo window on the whole primary screen, topmost, for
# the promo recording; `-Restore` returns it to the normal window band.
#
#   powershell.exe -NoProfile -ExecutionPolicy Bypass -File tools/promo/place-window.ps1
#   powershell.exe ... -File tools/promo/place-window.ps1 -Probe
#   powershell.exe ... -File tools/promo/place-window.ps1 -Restore
#
# The recorder calls it after the fixture window is ready and before ffmpeg starts.
# This process is DPI aware, so 1920 x 1080 are real screen pixels on a 200 % display.

param(
  [int]$X = 0,
  [int]$Y = 0,
  [int]$Width = 1920,
  [int]$Height = 1080,
  [switch]$Probe,
  [switch]$Restore
)

Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public struct RECT { public int Left, Top, Right, Bottom; }
public static class PromoWindow {
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  public static IntPtr Find(string title) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true;
      var sb = new StringBuilder(256); GetWindowText(h, sb, 256);
      if (sb.ToString() == title) { found = h; return false; }
      return true;
    }, IntPtr.Zero);
    return found;
  }
  public static string Rect(IntPtr h) {
    RECT r; GetWindowRect(h, out r);
    return string.Format("{0},{1} {2}x{3}", r.Left, r.Top, r.Right - r.Left, r.Bottom - r.Top);
  }
}
"@
[PromoWindow]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null

$title = "OpenClaw Shell"
$hwnd = [PromoWindow]::Find($title)
if ($hwnd -eq [IntPtr]::Zero) {
  if ($Probe) { exit 1 }
  Write-Error "no visible window titled '$title'"
  exit 1
}
if ($Probe) {
  Write-Output ("found {0} at {1}" -f $hwnd, [PromoWindow]::Rect($hwnd))
  exit 0
}
if ($Restore) {
  # HWND_NOTOPMOST, keep position and size, do not activate.
  [PromoWindow]::SetWindowPos($hwnd, [IntPtr](-2), 0, 0, 0, 0, 0x0001 -bor 0x0002 -bor 0x0010) | Out-Null
  Write-Output ("restored {0} at {1}" -f $hwnd, [PromoWindow]::Rect($hwnd))
  exit 0
}
# HWND_TOPMOST, SWP_SHOWWINDOW.
[PromoWindow]::SetWindowPos($hwnd, [IntPtr](-1), $X, $Y, $Width, $Height, 0x0040) | Out-Null
[PromoWindow]::SetForegroundWindow($hwnd) | Out-Null
Write-Output ("placed {0} at {1}" -f $hwnd, [PromoWindow]::Rect($hwnd))
