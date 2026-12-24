@echo off
setlocal
set "DEST=%LOCALAPPDATA%\SendToOVD"
set "PLUGIN=%APPDATA%\yt-dlp\plugins\max-resolution\yt_dlp_plugins\extractor"
mkdir "%DEST%" 2>nul
mkdir "%PLUGIN%" 2>nul
copy /y "%~dp0ovd-host.ps1" "%DEST%\" >nul || goto :fail
copy /y "%~dp0ovd-host.bat" "%DEST%\" >nul || goto :fail
copy /y "%~dp0max_resolution.py" "%PLUGIN%\" >nul || goto :fail
copy /y "%~dp0clip.py" "%PLUGIN%\" >nul || goto :fail
> "%DEST%\send_to_ovd.json" echo {"name":"send_to_ovd","description":"Send to Open Video Downloader","path":"ovd-host.bat","type":"stdio","allowed_extensions":["send-to-ovd@local"]}
reg add "HKCU\Software\Mozilla\NativeMessagingHosts\send_to_ovd" /ve /t REG_SZ /d "%DEST%\send_to_ovd.json" /f >nul || goto :fail
echo Done. The Firefox button can now talk to Open Video Downloader.
pause
exit /b 0
:fail
echo Something went wrong. Nothing else needs doing until it is fixed.
pause
exit /b 1
