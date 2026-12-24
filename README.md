# Video Download

Firefox button (Alt+Shift+Y) that downloads the current YouTube video with Open Video Downloader at the highest resolution. Windows only. Also in the right-click menu on YouTube videos, Shorts and links.

**Download a clip…** (in the same right-click menu) lets you set start and end and drag a crop box on the video. The whole video is downloaded, then cut and cropped before the app finishes, and saved as a separate "(clip …)" file. The cut part is re-encoded: it takes extra time and loses a little quality. An NVIDIA card is used if there is one.

On YouTube the right-click menu is Firefox's own, not YouTube's.

Setup, once: run `helper\install.bat`. It installs a small helper the button talks to and yt-dlp plugins that put resolution first and cut clips. `helper\uninstall.bat` removes both.

Needs "Enable shortcuts" left on in the app's settings. The plugins affect every yt-dlp run by this Windows user.
