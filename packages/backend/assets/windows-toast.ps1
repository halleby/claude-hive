# Every call Claude Hive makes to Windows' toast API (docs/specs/2026-12-02-notifications-on-windows.md).
#
# Run by notifications/windows.ts with Windows PowerShell 5.1, never pwsh 7, whose .NET has no WinRT:
#   powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File windows-toast.ps1 <request>
# The request is one argument: base64 of UTF-8 JSON { op, ... }, so no card title can reach this script as code, and
# the command line stays plain ASCII. The answer is one JSON line on stdout, UTF-8: { ok: true, ... }, or
# { ok: false, error } with exit code 1.
#
# Keep this file ASCII only: Windows PowerShell reads a .ps1 without a BOM in the ANSI code page. A test checks it.
#
# Ops:
#   show   { aumid, name, icon, xml, tag, group }  register the app under HKCU, then show the toast
#   remove { aumid, tag, group }                   take one toast out of Notification Center
#   prune  { aumid, group, keep: tag[] }           remove every toast in the group whose tag isn't kept
#   status { aumid }                               { setting, doNotDisturb }
#   play   { event, fallback }                     play the file Windows maps a sound event to: { played }

param([string]$Request)

$ErrorActionPreference = 'Stop'

# One JSON line, written as UTF-8 bytes straight to stdout, so no code page can garble it.
function Write-Answer($answer) {
  $line = ($answer | ConvertTo-Json -Compress -Depth 5) + "`n"
  $bytes = (New-Object System.Text.UTF8Encoding $false).GetBytes($line)
  $out = [Console]::OpenStandardOutput()
  $out.Write($bytes, 0, $bytes.Length)
  $out.Flush()
}

function Get-Notifications {
  [void][Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
  [void][Windows.UI.Notifications.ToastNotification, Windows.UI.Notifications, ContentType = WindowsRuntime]
  [void][Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime]
}

# The app's name and icon in the toast's header: HKCU\Software\Classes\AppUserModelId\<aumid>. Nothing is written under
# ...\Notifications\Settings, where Windows keeps the person's own choices.
function Register-App($aumid, $name, $icon) {
  $key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey("Software\Classes\AppUserModelId\$aumid")
  try {
    $key.SetValue('DisplayName', [string]$name, [Microsoft.Win32.RegistryValueKind]::String)
    $key.SetValue('IconUri', [string]$icon, [Microsoft.Win32.RegistryValueKind]::String)
  } finally {
    $key.Close()
  }
}

function Invoke-Show($req) {
  Get-Notifications
  Register-App $req.aumid $req.name $req.icon
  $doc = New-Object Windows.Data.Xml.Dom.XmlDocument
  $doc.LoadXml([string]$req.xml)
  $toast = New-Object Windows.UI.Notifications.ToastNotification $doc
  $toast.Tag = [string]$req.tag
  $toast.Group = [string]$req.group
  [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier([string]$req.aumid).Show($toast)
  return @{ ok = $true }
}

function Invoke-Remove($req) {
  Get-Notifications
  [Windows.UI.Notifications.ToastNotificationManager]::History.Remove([string]$req.tag, [string]$req.group, [string]$req.aumid)
  return @{ ok = $true }
}

function Invoke-Prune($req) {
  Get-Notifications
  $keep = @($req.keep | ForEach-Object { [string]$_ })
  $history = [Windows.UI.Notifications.ToastNotificationManager]::History
  $removed = 0
  foreach ($toast in @($history.GetHistory([string]$req.aumid))) {
    if ($toast.Group -ceq [string]$req.group -and -not ($keep -ccontains $toast.Tag)) {
      $history.Remove($toast.Tag, $toast.Group, [string]$req.aumid)
      $removed++
    }
  }
  return @{ ok = $true; removed = $removed }
}

# Do not disturb: the shell's quiet-hours profile, WNF_SHEL_QUIETHOURS_ACTIVE_PROFILE_CHANGED, read with
# NtQueryWnfStateData. Add-Type compiles it with the .NET Framework that ships with Windows. 0 is off; anything else is
# on. Any failure is null: it couldn't be read.
function Get-DoNotDisturb {
  try {
    if (-not ('HiveQuietHours' -as [type])) {
      Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

public static class HiveQuietHours {
  [DllImport("ntdll.dll")]
  private static extern int NtQueryWnfStateData(ref ulong stateName, IntPtr typeId, IntPtr explicitScope,
    out uint changeStamp, byte[] buffer, ref uint bufferSize);

  // WNF_SHEL_QUIETHOURS_ACTIVE_PROFILE_CHANGED
  private const ulong QuietHours = 0x0D83063EA3BF1C75UL;

  // The active profile, or -1 when it couldn't be read.
  public static int Profile() {
    ulong name = QuietHours;
    uint stamp;
    byte[] buffer = new byte[4];
    uint size = (uint)buffer.Length;
    int status = NtQueryWnfStateData(ref name, IntPtr.Zero, IntPtr.Zero, out stamp, buffer, ref size);
    if (status != 0) return -1;
    if (size == 0) return 0;
    if (size < 4) return -1;
    return BitConverter.ToInt32(buffer, 0);
  }
}
'@
    }
    $profile = [HiveQuietHours]::Profile()
    if ($profile -lt 0) { return $null }
    return ($profile -ne 0)
  } catch {
    return $null
  }
}

function Invoke-Status($req) {
  $setting = 'unknown'
  try {
    Get-Notifications
    $value = [string][Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier([string]$req.aumid).Setting
    switch ($value) {
      'Enabled' { $setting = 'on' }
      'DisabledForApplication' { $setting = 'off-for-app' }
      'DisabledForUser' { $setting = 'off-for-every-app' }
    }
  } catch {
    $setting = 'unknown'
  }
  return @{ ok = $true; setting = $setting; doNotDisturb = (Get-DoNotDisturb) }
}

# The file Windows maps a sound event to, from HKCU\AppEvents\Schemes\Apps\.Default\<event>\.Current. An empty mapping
# means Sound settings set it to (None): nothing plays. With no mapping, the fallback file plays.
function Invoke-Play($req) {
  $file = $null
  $key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey("AppEvents\Schemes\Apps\.Default\$([string]$req.event)\.Current")
  if ($null -ne $key) {
    try {
      $mapped = $key.GetValue('')
    } finally {
      $key.Close()
    }
    if ($null -ne $mapped) {
      $mapped = [Environment]::ExpandEnvironmentVariables([string]$mapped).Trim()
      if ($mapped -eq '') { return @{ ok = $true; played = $false } }
      $file = $mapped
    }
  }
  if ($null -eq $file) { $file = [Environment]::ExpandEnvironmentVariables([string]$req.fallback) }
  if (-not [System.IO.Path]::IsPathRooted($file)) { $file = Join-Path (Join-Path $env:SystemRoot 'Media') $file }
  $player = New-Object System.Media.SoundPlayer $file
  try {
    $player.PlaySync()
  } finally {
    $player.Dispose()
  }
  return @{ ok = $true; played = $true }
}

try {
  # Asked for by the spec, though the answer is written as bytes; it fails harmlessly where there's no console.
  try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false } catch { }
  if (-not $Request) { throw 'No request: pass base64 of UTF-8 JSON as the one argument.' }
  $json = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($Request))
  $req = $json | ConvertFrom-Json
  switch ([string]$req.op) {
    'show' { $answer = Invoke-Show $req }
    'remove' { $answer = Invoke-Remove $req }
    'prune' { $answer = Invoke-Prune $req }
    'status' { $answer = Invoke-Status $req }
    'play' { $answer = Invoke-Play $req }
    default { throw "There's no op called '$([string]$req.op)'." }
  }
  Write-Answer $answer
  exit 0
} catch {
  # A .NET call's own error, not PowerShell's "Exception calling ... with 0 argument(s)" around it.
  $failure = $_.Exception
  if ($failure -is [System.Management.Automation.MethodInvocationException] -and $null -ne $failure.InnerException) {
    $failure = $failure.InnerException
  }
  Write-Answer @{ ok = $false; error = $failure.Message }
  exit 1
}
