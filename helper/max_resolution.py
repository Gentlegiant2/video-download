"""yt-dlp plugin: rank resolution and frame rate above codec/container preference.

Open Video Downloader asks yt-dlp to prefer MP4-friendly codecs, which puts a
1080p H.264 stream ahead of a 4K one. This moves resolution to the front. A
lower quality picked in the app still applies, because that is a hard filter.
Delete the folder this file is in to undo.
"""
from yt_dlp.utils import FormatSorter

if not getattr(FormatSorter, '_max_resolution_patched', False):
    _original = FormatSorter.evaluate_params

    def _evaluate_params(self, params, sort_extractor):
        fields = list(params.get('format_sort') or [])
        start = 1 if fields and fields[0].startswith('lang') else 0
        fields[start:start] = ['res', 'fps']
        _original(self, {**params, 'format_sort': fields}, sort_extractor)

    FormatSorter.evaluate_params = _evaluate_params
    FormatSorter._max_resolution_patched = True
