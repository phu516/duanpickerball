$fontSourceDirectory = Join-Path $PSScriptRoot 'fonts'
$fontInstallDirectory = Join-Path $env:LOCALAPPDATA 'Microsoft\Windows\Fonts'
$fontRegistryPath = 'HKCU:\Software\Microsoft\Windows NT\CurrentVersion\Fonts'
New-Item -ItemType Directory -Path $fontInstallDirectory -Force | Out-Null
if (-not (Test-Path -LiteralPath $fontRegistryPath)) {
    New-Item -Path $fontRegistryPath | Out-Null
}

$fontEntries = @{
    'PlusJakartaSans-Regular.ttf' = 'Plus Jakarta Sans Regular (TrueType)'
    'PlusJakartaSans-Medium.ttf' = 'Plus Jakarta Sans Medium (TrueType)'
    'PlusJakartaSans-Bold.ttf' = 'Plus Jakarta Sans Bold (TrueType)'
    'PlusJakartaSans-ExtraBold.ttf' = 'Plus Jakarta Sans ExtraBold (TrueType)'
}

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class PickleZoneFontRegistration {
    [DllImport("gdi32.dll", CharSet = CharSet.Unicode)]
    public static extern int AddFontResourceEx(string path, uint flags, IntPtr reserved);
    [DllImport("user32.dll", SetLastError = true)]
    public static extern IntPtr SendMessageTimeout(IntPtr window, uint message,
        UIntPtr wParam, IntPtr lParam, uint flags, uint timeout, out UIntPtr result);
}
'@

foreach ($entry in $fontEntries.GetEnumerator()) {
    $sourcePath = Join-Path $fontSourceDirectory $entry.Key
    $installedPath = Join-Path $fontInstallDirectory $entry.Key
    Copy-Item -LiteralPath $sourcePath -Destination $installedPath -Force -ErrorAction Stop
    New-ItemProperty -Path $fontRegistryPath -Name $entry.Value -Value $installedPath -PropertyType String -Force | Out-Null
    $registeredCount = [PickleZoneFontRegistration]::AddFontResourceEx($installedPath, 0, [IntPtr]::Zero)
    [PSCustomObject]@{ Font = $entry.Value; Registered = $registeredCount; Path = $installedPath }
}
$broadcastResult = [UIntPtr]::Zero
[PickleZoneFontRegistration]::SendMessageTimeout([IntPtr]0xffff, 0x001d,
    [UIntPtr]::Zero, [IntPtr]::Zero, 2, 3000, [ref]$broadcastResult) | Out-Null
