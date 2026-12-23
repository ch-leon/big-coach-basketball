#!/usr/bin/env bash
# Cut the game's music from Leon's two masters of the anthem (#977).
#
#   scripts/music-cuts.sh <instrumental.wav> <vocal.wav>
#
# The masters are "Powerplay" (instrumental) and "Big Coach" (the same song with
# vocals), 2:48 each, made by Leon in Gemini. They are not in the repo (32 MB each).
# Cut points sit on the song's bar lines: about 108 BPM, a bar every 2.228 s, the
# band coming in at 0:08.85. Move a cut by changing its numbers below and re-run.
#
# Needs macOS ffmpeg with the AudioToolbox AAC encoder (aac_at).
set -euo pipefail
inst=${1:?instrumental wav}
vocal=${2:?vocal wav}
out=$(cd "$(dirname "$0")/.." && pwd)/public/audio/music
mkdir -p "$out"

# The masters run hot (-14 LUFS, peaks over 0 dBFS). Bring them down and limit
# the peaks so the game's limiter is not doing the work.
level="volume=-3dB,alimiter=limit=0.84:level=false"

cut() { # name source start end bitrate extra-filters
  ffmpeg -hide_banner -loglevel error -y -ss "$3" -to "$4" -i "$2" \
    -vn -map_metadata -1 -af "$level${6:+,$6}" -ar 44100 -ac 2 -c:a aac_at -b:a "$5" -movflags +faststart "$out/$1.m4a"
}

# Title: the whole vocal song, looped on the title screen. Streamed, not decoded.
cut title "$vocal" 0 168.28 112k
# Walk-out: two bars of intro, then the hook riff, fading as the crowd takes over.
cut walkout "$inst" 4.40 19.30 128k "afade=t=in:d=0.05,afade=t=out:st=13.36:d=1.54"
# Full-time win: the last bar and the final hit, ringing out.
cut win "$inst" 162.55 168.28 128k "afade=t=in:d=0.03"
# Premiership: the vocal final chorus to the end.
cut premiership "$vocal" 133.62 168.28 128k "afade=t=in:d=0.02"

ls -l "$out"
