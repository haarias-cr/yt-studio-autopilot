#!/bin/bash
# captions_fallback.sh VIDEO_ID FOLDER NAME [langs...]
# Uploads FOLDER/NAME.<lang>.srt for each language: official API first, YouTube Studio when the API fails
# (usually the daily quota). Prints one line per language. Default languages: en es pt fr it zh-Hans.
# Example (nightly cron):  scripts/captions_fallback.sh dQw4w9WgXcQ out my-short >> captions.log 2>&1
cd "$(dirname "$(readlink -f "$0")")/.." || exit 1
V=$1; DIR=$2; NAME=$3; shift 3; LANGS=${*:-"en es pt fr it zh-Hans"}
PY=${PYTHON:-python3}
for L in $LANGS; do
  F="$DIR/$NAME.$L.srt"; [ -f "$F" ] || { echo "$V $L: missing $F"; continue; }
  case $L in   # API code | display name | YouTube Studio menu name
    en) C=en; N="English"; S="English";;          es) C=es; N="Español"; S="Spanish";;
    pt) C=pt-BR; N="Português (Brasil)"; S="Portuguese (Brazil)";; fr) C=fr; N="Français"; S="French";;
    it) C=it; N="Italiano"; S="Italian";;         zh-Hans) C=zh-Hans; N="中文（简体）"; S="Chinese (Simplified)";;
    *) C=$L; N=$L; S=$L;;
  esac
  R=$($PY api/youtube_api.py captions --video-id "$V" --file "$F" --language "$C" --name "$N" < /dev/null 2>&1 | tail -1)
  if ! echo "$R" | grep -q "✓"; then
    DF=""; [ "$L" = "${DEFAULT_LANG:-en}" ] && DF="--default"
    R="(studio) $(studio/with-lock.sh node studio/captions.js "$V" "$F" "$S" $DF < /dev/null 2>&1 | grep "✓\|ERROR" | head -1)"
  fi
  echo "$V $L: $R"
done
