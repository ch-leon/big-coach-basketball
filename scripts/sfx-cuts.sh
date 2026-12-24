#!/usr/bin/env bash
# Cut the game's sound effects from their source recordings.
#
#   scripts/sfx-cuts.sh <folder of sources>
#
# Every source is CC0 and listed in docs/audio-credits.md with its page. The sources are
# not in the repo. The folder holds them under these names:
#   <id>.mp3    Freesound's high-quality preview of sound <id>
#   *.ogg       files from the Kenney and rubberduck packs, under their own names
#   *.wav       files from Ben Burnes's Organic Wooshes, under their own names
#
# Move a cut by changing its numbers here and running this again. One-shots are cut to the
# same peak, so how loud each sits in the game is only SFX_SAMPLES in src/fx/audio.ts.
set -euo pipefail
src=$(cd "${1:?folder of sources}" && pwd)
out=$(cd "$(dirname "$0")/.." && pwd)/public/audio/sfx
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$out"

PEAK=-2

# cut <name> <channels> <bitrate> <filter graph ending in [o]> <source>...
cut() {
  local name=$1 ch=$2 rate=$3 graph=$4 inputs=() f peak
  shift 4
  for f in "$@"; do inputs+=(-i "$src/$f"); done
  ffmpeg -nostdin -hide_banner -loglevel error -y "${inputs[@]}" -filter_complex "$graph" -map '[o]' -ar 44100 -ac "$ch" -c:a pcm_f32le "$tmp/$name.wav"
  # astats reads float peaks over 0 dBFS; volumedetect would clip them.
  peak=$(ffmpeg -nostdin -hide_banner -i "$tmp/$name.wav" -af astats=measure_perchannel=none -f null - 2>&1 | sed -n 's/.*Peak level dB: //p' | tail -1)
  ffmpeg -nostdin -hide_banner -loglevel error -y -i "$tmp/$name.wav" -af "volume=$(awk "BEGIN{print $PEAK-($peak)}")dB" \
    -map_metadata -1 -c:a aac -b:a "$rate" -movflags +faststart "$out/$name.m4a"
}
# A stretch of input $1 from $2 for $3 seconds, fading over the last $4.
bit() { echo "[$1]atrim=start=$2:duration=$3,asetpts=PTS-STARTPTS,aresample=44100,aformat=channel_layouts=stereo,afade=t=in:d=0.004,afade=t=out:st=$(awk "BEGIN{print $3-$4}"):d=$4"; }
MIX="amix=normalize=0:duration=longest"

# ── The stands ──
cut crowd-roar-1 2 96k "$(bit 0 2.9 7 3.5)[o]" 528799.mp3
cut crowd-roar-2 2 96k "$(bit 0 112.7 6.5 3)[o]" 494360.mp3
# A groan: two of the same crowd's sighs laid together.
cut crowd-groan 2 80k "$(bit 0 0.95 3.4 1.6)[a];$(bit 1 2.85 3 1.6),adelay=90|90[b];[a][b]$MIX,highpass=f=110[o]" 763880.mp3 764324.mp3

# ── The club and the coach ──
cut click-1 1 64k "$(bit 0 0 0.09 0.03)[o]" click1.ogg
cut click-2 1 64k "$(bit 0 0 0.05 0.02)[o]" click2.ogg
cut click-3 1 64k "$(bit 0 0.015 0.065 0.02)[o]" click3.ogg
cut coin-1 1 64k "$(bit 0 0 0.6 0.15)[o]" item_coins_02.ogg
cut coin-2 1 64k "$(bit 0 0 0.45 0.12)[o]" item_coins_03.ogg
cut coin-3 1 64k "$(bit 0 0 0.4 0.12)[o]" item_coins_01.ogg
hammer="$(bit 0 0 0.3 0.1)[a];$(bit 1 0 0.23 0.08),volume=-3dB,adelay=210|210[b];$(bit 0 0 0.3 0.1),volume=-1dB,adelay=430|430[c]"
cut build-1 1 64k "$hammer;[a][b][c]amix=inputs=3:normalize=0:duration=longest[o]" wood_hammer_01.ogg wood_hammer_02.ogg
cut build-2 1 64k "$hammer;[a][b][c]amix=inputs=3:normalize=0:duration=longest[o]" wood_hammer_02.ogg wood_hammer_01.ogg

du -ch "$out"/*.m4a | tail -1
