@echo off
reg delete "HKCU\Software\Mozilla\NativeMessagingHosts\send_to_ovd" /f >nul 2>nul
rmdir /s /q "%LOCALAPPDATA%\SendToOVD" 2>nul
rmdir /s /q "%APPDATA%\yt-dlp\plugins\max-resolution" 2>nul
echo Removed.
pause
