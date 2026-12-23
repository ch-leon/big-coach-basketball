#!/usr/bin/env bash
# Cut the game's music from Leon's masters: the anthem (#977) and Scrum Call (match intros).
#
#   scripts/music-cuts.sh <instrumental.wav> <vocal.wav> <scrum-call.wav>
#
# The masters are "Powerplay" (instrumental) and "Big Coach" (the same song with
# vocals), 2:48 each, made by Leon in Google's Flow Music. They are not in the repo (32 MB each).
# Cut points sit on the song's bar lines: about 108 BPM, a bar every 2.228 s, the
# band coming in at 0:08.86. Move a cut by changing its numbers below and re-run.
#
# "Scrum Call" is 3:14 at about the same tempo: a quiet build, the band in at 0:11.86, a fill and a beat
# of silence into the big riff at 0:25.01, and a breakdown that slams at 1:47.98 and hooks at 1:50.94.
# MUSIC_CUES in src/fx/audio.ts holds each cut's `hit`, the second of the FILE where the teams run out, and
# src/ui/openers/beats.ts the beats before it: move a cut's start and move them with it.
#
# Needs macOS ffmpeg with the AudioToolbox AAC encoder (aac_at).
set -euo pipefail
inst=${1:?instrumental wav}
vocal=${2:?vocal wav}
scrum=${3:?scrum call wav}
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
# Walk-out (finals): the band already in under the opener, its single hits, then the hook (hit at 13.44)
# as the teams run out, fading as the crowd takes over.
cut walkout "$inst" 12.90 33.40 128k "afade=t=in:d=0.05,afade=t=out:st=18.00:d=2.50"
# Run-out (every other match): Scrum Call with the band already in, the fill, the silence, the riff (hit at 13.44).
cut runout "$scrum" 11.57 32.10 128k "afade=t=in:d=0.02,afade=t=out:st=18.00:d=2.50"
# Second half: Scrum Call's slams, the hook 3.28 s in.
cut restart "$scrum" 107.66 118.70 128k "afade=t=in:d=0.10,afade=t=out:st=8.40:d=2.60"
# Full-time win: the last bar and the final hit, ringing out.
cut win "$inst" 162.55 168.28 128k "afade=t=in:d=0.03"
# Premiership: the vocal final chorus to the end.
cut premiership "$vocal" 133.62 168.28 128k "afade=t=in:d=0.02"

ls -l "$out"
