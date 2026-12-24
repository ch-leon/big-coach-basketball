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
# The bed: a Dutch league ground under a bigger, steadier crowd. 20 s, its last 2 s crossfaded into its
# first so the loop has no seam, then a second more of the same so the loop points can sit clear of the
# encoder's padding. CROWD_LOOP in audio.ts holds the loop's length.
# Evened out, so one clap near the microphone does not come round every 20 seconds.
even="acompressor=threshold=-26dB:ratio=5:attack=2:release=120"
cut crowd-mix 2 96k "$(bit 0 19 22 0.01),$even[a];$(bit 1 23 22 0.01),volume=-5dB[b];[a][b]$MIX,highpass=f=70,$even[o]" 494360.mp3 528799.mp3
rm "$out/crowd-mix.m4a"
mix=$tmp/crowd-mix.wav
ffmpeg -nostdin -hide_banner -loglevel error -y -ss 20 -t 2 -i "$mix" -t 20 -i "$mix" -filter_complex "[0][1]acrossfade=d=1.99:c1=qsin:c2=qsin[o]" -map '[o]' -c:a pcm_f32le "$tmp/loop.wav"
CROWD_LOOP_SECONDS=20.01 # what that leaves: 2 + 20 - 1.99
src=$tmp cut crowd-bed 2 96k "[0][1]concat=n=2:v=0:a=1,atrim=0:$(awk "BEGIN{print $CROWD_LOOP_SECONDS+1}")[o]" loop.wav loop.wav

# A try: the ground going up for a goal, twice over.
cut crowd-roar-1 2 96k "$(bit 0 2.9 7 3.5)[o]" 528799.mp3
cut crowd-roar-2 2 96k "$(bit 0 112.7 6.5 3)[o]" 494360.mp3
cut crowd-cheer 2 80k "$(bit 0 66.8 3.4 1.8)[o]" 494360.mp3
cut crowd-applause 2 80k "$(bit 0 0.1 5.6 3)[o]" 57587.mp3
# A miss: a crowd building, then let down. A groan: two of the same crowd's sighs laid together.
cut crowd-ooh 2 80k "$(bit 0 2.0 3.6 1.4),afade=t=in:d=0.35[o]" 763884.mp3
cut crowd-groan 2 80k "$(bit 0 0.95 3.4 1.6)[a];$(bit 1 2.85 3 1.6),adelay=90|90[b];[a][b]$MIX,highpass=f=110[o]" 763880.mp3 764324.mp3

# ── The referee and the timekeeper ──
cut whistle 1 64k "$(bit 0 0.09 1.3 0.7)[o]" 218318.mp3
cut whistle-long 1 64k "$(bit 0 0.09 0.55 0.08)[a];$(bit 0 0.09 1.6 0.9),adelay=620|620[b];[a][b]$MIX[o]" 218318.mp3
cut siren 2 80k "$(bit 0 4.1 3.2 0.5)[o]" 702099.mp3

# ── Bodies and the ball ──
# A tackle is a punch for the hit, a body going down, and a jersey: the thuds alone are all below
# what a phone's speaker can play.
tackle() { # name punch cloth fall from length [dB on the fall]
  cut "$1" 1 64k "$(bit 0 0 0.45 0.2)[p];$(bit 1 0.03 0.4 0.2),volume=5dB[c];$(bit 2 "$5" "$6" 0.12),volume=${7:-0}dB[f];[p][c][f]amix=inputs=3:normalize=0:duration=longest,highpass=f=45[o]" "$2" "$3" "$4"
}
tackle tackle-1 impactPunch_medium_000.ogg cloth1.ogg 395331.mp3 0.08 0.4
tackle tackle-2 impactPunch_medium_001.ogg cloth2.ogg 187136.mp3 0.33 0.32
tackle tackle-3 impactPunch_medium_002.ogg cloth3.ogg 504626.mp3 0.38 0.42 3
tackle tackle-4 impactPunch_medium_003.ogg dropLeather.ogg 395331.mp3 0.13 0.3
tackle tackle-5 impactPunch_medium_004.ogg cloth1.ogg 504617.mp3 0.28 0.4 -3
tackle tackle-big-1 impactPunch_heavy_000.ogg dropLeather.ogg 504626.mp3 0.38 1.0 6
tackle tackle-big-2 impactPunch_heavy_001.ogg cloth1.ogg 187136.mp3 0.33 0.6 3
tackle tackle-big-3 impactPunch_heavy_002.ogg dropLeather.ogg 504617.mp3 0.28 0.8
tackle tackle-big-4 impactPunch_heavy_003.ogg cloth1.ogg 395331.mp3 0.08 0.7 4
cut boot-1 1 64k "$(bit 0 0.035 0.3 0.15)[o]" 555042.mp3
cut boot-2 1 64k "$(bit 0 0.53 0.3 0.15)[o]" 816823.mp3
cut boot-3 1 64k "$(bit 0 0.05 0.2 0.12)[o]" 261267.mp3
# A catch is a football into hands, which is all weight, and a ball into a mitt for the smack of it: each
# brought to its own level first. High-passed, like the tackles, for a phone's speaker.
catch() { # name ball-from ball-dB mitt-from mitt-dB
  cut "$1" 1 64k "$(bit 0 "$2" 0.22 0.12),highpass=f=110,volume=$3dB[b];$(bit 1 "$4" 0.14 0.09),lowpass=f=3200,volume=$5dB[m];[b][m]$MIX[o]" 94647.mp3 445527.mp3
}
catch catch-1 1.375 9 6.565 1
catch catch-2 9.705 9 4.255 -2
catch catch-3 13.115 10 5.375 5
cut whoosh-1 1 64k "$(bit 0 0 0.36 0.1)[o]" "Classic Swish 1.wav"
cut whoosh-2 1 64k "$(bit 0 0.02 0.45 0.1)[o]" "Classic Swish 3.wav"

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
cut play-called 1 64k "$(bit 0 0 0.12 0.06)[a];$(bit 1 0 0.1 0.05),volume=-4dB[b];[a][b]$MIX[o]" wood_hammer_02.ogg click3.ogg
cut call-paid 1 64k "$(bit 0 0 0.54 0.2)[o]" confirmation_002.ogg

du -ch "$out"/*.m4a | tail -1
