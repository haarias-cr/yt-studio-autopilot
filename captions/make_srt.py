"""make_srt.py: turn word-level timings into caption cues, then write one .srt per language with the same timing.

  python captions/make_srt.py cues  words.json cues.en.json      -> splits the words into short cues (edit/translate them)
  python captions/make_srt.py srt   cues.en.json out/NAME [es.json fr.json ...]
                                                                -> out/NAME.en.srt, out/NAME.es.srt, ...

words.json: {"words": [{"w": "Hello", "s": 0.00, "e": 0.32}, ...]}  (s/e in seconds; most TTS and
            speech-to-text tools can give word timings). See examples/words.example.json.
<lang>.json: a list of strings, one translation per English cue, in the same order (e.g. es.json, zh-Hans.json).
             The file name (without .json) becomes the language code in the output name.
"""
import json, sys
from pathlib import Path


def cues(words, max_chars=40, max_dur=3.0):
    """Greedy split: end a cue at punctuation once it has some length, or before it gets too long/slow."""
    out, cur = [], []
    for i, w in enumerate(words):
        nxt = words[i + 1] if i + 1 < len(words) else None
        cur.append(w)
        text = " ".join(x["w"] for x in cur)
        longer = text + " " + nxt["w"] if nxt else text
        if nxt is None or (w["w"][-1] in ".,?!:;" and len(text) >= 14) or len(longer) > max_chars or nxt["e"] - cur[0]["s"] > max_dur:
            out.append({"s": round(cur[0]["s"], 3), "e": round(cur[-1]["e"], 3), "t": text})
            cur = []
    return out


def ts(t):
    h, m, s = int(t // 3600), int(t % 3600 // 60), t % 60
    return f"{h:02}:{m:02}:{s:06.3f}".replace(".", ",")


def write_srt(path, en, texts):
    lines = []
    for i, (c, t) in enumerate(zip(en, texts)):
        end = min(c["e"] + 0.25, en[i + 1]["s"] - 0.02) if i + 1 < len(en) else c["e"] + 0.6   # small hold, never overlapping
        lines.append(f"{i + 1}\n{ts(c['s'])} --> {ts(end)}\n{t}\n")
    Path(path).write_text("\n".join(lines), encoding="utf-8")


def main():
    if len(sys.argv) >= 4 and sys.argv[1] == "cues":
        words = json.loads(Path(sys.argv[2]).read_text(encoding="utf-8"))["words"]
        c = cues(words)
        Path(sys.argv[3]).write_text(json.dumps(c, ensure_ascii=False, indent=1), encoding="utf-8")
        for x in c:
            print(x["t"])
    elif len(sys.argv) >= 4 and sys.argv[1] == "srt":
        en = json.loads(Path(sys.argv[2]).read_text(encoding="utf-8"))
        base = Path(sys.argv[3]); base.parent.mkdir(parents=True, exist_ok=True)
        write_srt(f"{base}.en.srt", en, [c["t"] for c in en])
        for f in sys.argv[4:]:
            tr = json.loads(Path(f).read_text(encoding="utf-8"))
            assert len(tr) == len(en), f"{f}: {len(tr)} lines, expected {len(en)}"
            write_srt(f"{base}.{Path(f).stem}.srt", en, tr)
        print("ok")
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()
