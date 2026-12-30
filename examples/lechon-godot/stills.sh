#!/bin/zsh
# usage: ./stills.sh 2.0 6.5 ...   -> stills/s_<t>.png (1080x1920, Metal, real window)
cd "$(dirname "$0")"
mkdir -p stills
for T in "$@"; do
  godot --path . res://scenes/lechon.tscn --write-movie "stills/s_${T}.png" --fixed-fps 30 --quit-after 1 -- --still=${T} 2>&1 | grep -E "SCRIPT ERROR|SHADER ERROR|ERROR|METRICS|PIG |BEN |GLB |  ben|  helper|  pig|at:|Parse" | head -24
  mv -f "stills/s_${T}00000000.png" "stills/s_${T}.png" 2>/dev/null
  rm -f "stills/s_${T}.wav"
done
