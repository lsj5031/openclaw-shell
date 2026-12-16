# Brings the demo window ("OpenClaw Shell") to the foreground so Tab traversal reaches it.
# Windows delivers keyboard focus traversal only to the active window; the visual harness
# runs this before its keyboard-focus flows (19, 21, 23, 24). With -HoldMs it also brings
# the window back if something takes the foreground while the flow runs.
param([int]$HoldMs = 0)
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class FocusWin {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool attach);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
}
"@
$ws = New-Object -ComObject WScript.Shell
$target = Get-Process | Where-Object { $_.MainWindowTitle -eq 'OpenClaw Shell' } | Select-Object -First 1
if (-not $target) { exit 1 }
$h = $target.MainWindowHandle

function Test-Focused {
  $now = [FocusWin]::GetForegroundWindow()
  $nowPid = 0
  [void][FocusWin]::GetWindowThreadProcessId($now, [ref]$nowPid)
  return ($nowPid -eq $target.Id)
}

function Activate-Target {
  if (Test-Focused) { return $true }
  $fg = [FocusWin]::GetForegroundWindow()
  $fgPid = 0
  $fgThread = [FocusWin]::GetWindowThreadProcessId($fg, [ref]$fgPid)
  [void][FocusWin]::ShowWindow($h, 9)
  $me = [FocusWin]::GetCurrentThreadId()
  [void][FocusWin]::AttachThreadInput($me, $fgThread, $true)
  [void][FocusWin]::BringWindowToTop($h)
  [void][FocusWin]::SetWindowPos($h, [IntPtr](-1), 0, 0, 0, 0, 0x0003)
  [void][FocusWin]::SetWindowPos($h, [IntPtr](-2), 0, 0, 0, 0, 0x0003)
  [void][FocusWin]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero)
  [void][FocusWin]::SetForegroundWindow($h)
  [void][FocusWin]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
  [void][FocusWin]::AttachThreadInput($me, $fgThread, $false)
  if (-not (Test-Focused)) { try { [void]$ws.AppActivate($target.Id) } catch {} }
  Start-Sleep -Milliseconds 150
  return (Test-Focused)
}

$deadline = [DateTime]::Now.AddMilliseconds([Math]::Max($HoldMs, 0))
$misses = 0
while ($true) {
  if (Activate-Target) {
    $misses = 0
  } else {
    $misses++
    if ($misses -ge 3 -and $HoldMs -le 0) { break }
  }
  if ($HoldMs -le 0) { break }
  if ([DateTime]::Now -ge $deadline) { break }
  Start-Sleep -Milliseconds 150
}
if (Test-Focused) { exit 0 } else { exit 1 }
