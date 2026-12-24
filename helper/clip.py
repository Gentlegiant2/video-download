"""yt-dlp plugin: cut and crop one download, as chosen on the YouTube page.

The Firefox helper leaves <video id>.json in %LOCALAPPDATA%\\SendToOVD\\clips.
The next real download of that video is saved under its own "(clip ...)" name,
then trimmed and cropped before yt-dlp finishes, so the app waits for it.
"""
import json
import os
import re
import time

from yt_dlp.postprocessor.ffmpeg import FFmpegPostProcessor
from yt_dlp.utils import Popen, PostProcessingError
from yt_dlp.YoutubeDL import YoutubeDL

MAX_AGE = 30 * 60  # seconds a selection stays valid


def _pending(video_id):
    if not re.fullmatch(r'[\w-]{1,64}', video_id or ''):
        return None, None
    path = os.path.join(os.environ.get('LOCALAPPDATA', ''), 'SendToOVD', 'clips', video_id + '.json')
    try:
        with open(path, encoding='utf-8-sig') as f:
            clip = json.load(f)
        if time.time() - os.path.getmtime(path) > MAX_AGE:
            os.remove(path)
            return None, None
    except (OSError, ValueError):
        return None, None
    return path, clip


def _label(clip):
    def clock(seconds):
        minutes, seconds = divmod(int(seconds), 60)
        return f'{minutes}m{seconds:02d}s'
    stamp = time.strftime('%H%M%S', time.localtime(clip.get('created', 0)))
    return f" (clip {clock(clip['start'])}-{clock(clip['end'])} {stamp})"


def _add_label(template, label):
    if '.%(ext)s' in template:
        return template.replace('.%(ext)s', label + '.%(ext)s')
    return template + label


def _cut(ydl, source, clip):
    ffmpeg = FFmpegPostProcessor(ydl)
    ffmpeg.check_version()
    start, end, crop = float(clip['start']), float(clip['end']), clip.get('crop')
    stem, ext = os.path.splitext(source)
    # WebM cannot hold the re-encoded picture, so such a clip is saved as MKV.
    result = stem + '.mkv' if ext.lower() == '.webm' else source
    ext = os.path.splitext(result)[1]
    output = f'{stem}.cutting{ext}'

    seek = ['-ss', f'{start:.3f}', '-t', f'{end - start:.3f}']
    command = [ffmpeg.executable, '-y', '-hide_banner', '-loglevel', 'error', *seek, '-i', source]
    # A second, unseeked input keeps the embedded thumbnail, which seeking would drop.
    command += ['-i', source, '-map', '0:V?', '-map', '0:a?', '-map', '0:s?', '-map', '0:t?']
    if ext.lower() in ('.mp4', '.m4v', '.mov'):
        command += ['-map', '1:v:1?', '-disposition:v:1', 'attached_pic']
    command += ['-map_metadata', '0', '-map_chapters', '-1', '-c', 'copy']
    # Copied sound would start at the video keyframe before the cut; re-encoding starts it on time.
    audio = {'.mp3': 'libmp3lame', '.opus': 'libopus', '.ogg': 'libopus', '.flac': 'flac', '.wav': 'pcm_s16le'}
    command += ['-c:a', audio.get(ext.lower(), 'aac')]
    if ext.lower() not in ('.flac', '.wav'):
        command += ['-b:a', '192k']

    filters = 'format=yuv420p'
    if crop:
        x, y, w, h = (float(crop[k]) for k in 'xywh')
        filters = (f'crop=trunc(iw*{w:.6f}/2)*2:trunc(ih*{h:.6f}/2)*2:'
                   f'trunc(iw*{x:.6f}/2)*2:trunc(ih*{y:.6f}/2)*2,{filters}')
    command += ['-filter:v:0', filters]
    if ext.lower() == '.mp4':
        command += ['-movflags', '+faststart']

    # Graphics card first; H.264 is limited to 4096 pixels there, HEVC goes higher.
    encoders = [
        ['-c:v:0', 'h264_nvenc', '-preset', 'p6', '-rc', 'vbr', '-cq', '19', '-b:v:0', '0'],
        ['-c:v:0', 'hevc_nvenc', '-preset', 'p6', '-rc', 'vbr', '-cq', '21', '-b:v:0', '0', '-tag:v:0', 'hvc1'],
        ['-c:v:0', 'libx264', '-preset', 'medium', '-crf', '18'],
    ]
    error = ''
    for encoder in encoders:
        ydl.to_screen(f'[clip] Cutting and cropping with {encoder[1]}')
        _, error, code = Popen.run([*command, *encoder, output], text=True, stdout=-1, stderr=-1)
        if code == 0:
            os.replace(output, result)
            if result != source:
                os.remove(source)
            return result
    if os.path.exists(output):
        os.remove(output)
    raise PostProcessingError(f'Could not cut the clip: {(error or "").strip()[-400:]}')


if not getattr(YoutubeDL, '_clip_patched', False):
    _process_video_result = YoutubeDL.process_video_result
    _post_process = YoutubeDL.post_process

    def process_video_result(self, info_dict, download=True):
        only_looking = any(self.params.get(k) for k in ('simulate', 'skip_download', 'dump_single_json'))
        path, clip = _pending(info_dict.get('id')) if download and not only_looking else (None, None)
        if not clip:
            return _process_video_result(self, info_dict, download)
        template = self.params.get('outtmpl')
        label = _label(clip).replace('%', '%%')
        self.params['outtmpl'] = {**template, 'default': _add_label(template['default'], label)}
        self._clip = (path, clip)
        try:
            return _process_video_result(self, info_dict, download)
        finally:
            self.params['outtmpl'] = template
            self._clip = None

    def post_process(self, filename, info, files_to_move=None):
        info = _post_process(self, filename, info, files_to_move)
        if getattr(self, '_clip', None):
            path, clip = self._clip
            info['filepath'] = _cut(self, info['filepath'], clip)
            try:
                os.remove(path)
            except OSError:
                pass
        return info

    YoutubeDL.process_video_result = process_video_result
    YoutubeDL.post_process = post_process
    YoutubeDL._clip_patched = True
