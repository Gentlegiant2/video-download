# Video Download

Firefox button (Alt+Shift+Y) that downloads the current YouTube video with Open Video Downloader at the highest resolution. Windows only. Also in the right-click menu on YouTube videos, Shorts and links.

On YouTube the right-click menu is Firefox's own, not YouTube's.

Setup, once: run `helper\install.bat`. It installs a small helper the button talks to and a yt-dlp plugin that puts resolution first. `helper\uninstall.bat` removes both.

Needs "Enable shortcuts" left on in the app's settings. The plugin affects every yt-dlp run by this Windows user.
