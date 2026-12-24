# Native messaging host: opens Open Video Downloader and starts a download of one link
# using the app's own "add and download" hotkey (Alt+Shift+D, reads the clipboard).
$ErrorActionPreference = 'Stop'

function Read-Message {
    $in = [Console]::OpenStandardInput()
    $header = New-Object byte[] 4
    $got = 0
    while ($got -lt 4) { $n = $in.Read($header, $got, 4 - $got); if ($n -le 0) { exit }; $got += $n }
    $length = [BitConverter]::ToInt32($header, 0)
    if ($length -le 0 -or $length -gt 65536) { throw 'Bad message length' }
    $body = New-Object byte[] $length
    $got = 0
    while ($got -lt $length) { $n = $in.Read($body, $got, $length - $got); if ($n -le 0) { exit }; $got += $n }
    [Text.Encoding]::UTF8.GetString($body) | ConvertFrom-Json
}

function Write-Message($object) {
    $bytes = [Text.Encoding]::UTF8.GetBytes(($object | ConvertTo-Json -Compress))
    $out = [Console]::OpenStandardOutput()
    $out.Write([BitConverter]::GetBytes([int]$bytes.Length), 0, 4)
    $out.Write($bytes, 0, $bytes.Length)
    $out.Flush()
}

Add-Type -Namespace Ovd -Name Keys -MemberDefinition @'
[DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, System.UIntPtr extra);
[DllImport("user32.dll")] public static extern short GetAsyncKeyState(int vk);
'@

function Get-App { Get-Process -Name 'open-video-downloader' -ErrorAction SilentlyContinue }

try {
    $url = [string](Read-Message).url
    if ($url -notmatch '^https://www\.youtube\.com/(watch\?v=[\w-]{11}|playlist\?list=[\w-]+)$') {
        throw 'Not a YouTube link'
    }

    if (-not (Get-App)) {
        $exe = Join-Path $env:LOCALAPPDATA 'Open Video Downloader\open-video-downloader.exe'
        if (-not (Test-Path $exe)) { throw "Open Video Downloader not found at $exe" }
        # Started through Explorer so Firefox does not close the app when this helper exits.
        Start-Process explorer.exe -ArgumentList "`"$exe`""
        $deadline = (Get-Date).AddSeconds(45)
        while (-not (Get-App | Where-Object { $_.MainWindowHandle -ne 0 })) {
            if ((Get-Date) -gt $deadline) { throw 'The app did not open in time' }
            Start-Sleep -Milliseconds 250
        }
        Start-Sleep -Seconds 4
    }

    # Wait for the keys of the Firefox shortcut to be released (Shift, Ctrl, Alt, Win).
    $deadline = (Get-Date).AddSeconds(5)
    while ((0x10, 0x11, 0x12, 0x5B, 0x5C | Where-Object { [Ovd.Keys]::GetAsyncKeyState($_) -band 0x8000 })) {
        if ((Get-Date) -gt $deadline) { throw 'A modifier key is still held down' }
        Start-Sleep -Milliseconds 50
    }

    $previous = $null
    try { $previous = Get-Clipboard -Raw } catch { }
    Set-Clipboard -Value $url

    foreach ($vk in 0x12, 0x10, 0x44) { [Ovd.Keys]::keybd_event($vk, 0, 0, [UIntPtr]::Zero) }
    foreach ($vk in 0x44, 0x10, 0x12) { [Ovd.Keys]::keybd_event($vk, 0, 2, [UIntPtr]::Zero) }

    Start-Sleep -Milliseconds 1500
    if ($previous) { try { Set-Clipboard -Value $previous } catch { } }

    Write-Message @{ ok = $true }
} catch {
    Write-Message @{ ok = $false; error = $_.Exception.Message }
}
