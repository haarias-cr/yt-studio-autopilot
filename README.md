# yt-studio-autopilot

Small, dependable tools for a solo YouTube channel that publishes on a schedule:

- **Official API** (`api/`): upload videos with resumable uploads and retries, schedule them, set thumbnails, upload caption tracks.
- **YouTube Studio automation** (`studio/`): the jobs the Data API can't do, or can't afford once the daily quota is gone.
  - upload a video as private without quota,
  - set a Short's **Related video** (the link under a Short that sends viewers to your long video; the API has no field for it),
  - publish a video now,
  - upload and publish **captions** in any language,
  - read the status and related video of a list of videos, and list your Shorts.
- **Multilingual captions** (`captions/`): split word-level timings into readable cues, then write one `.srt` per language with identical timing.
- **Quota fallback** (`scripts/captions_fallback.sh`): try the API first and switch to Studio when the API fails.

It grew out of running a small educational channel with daily Shorts and captions in six languages, where the default
10,000-unit daily quota runs out quickly: one upload costs about 1,600 units and each caption track about 400.

## How the Studio part works

The `studio/` scripts drive YouTube Studio with [Playwright](https://playwright.dev) using a **dedicated Chrome profile** that you
sign in to once by hand (`npm run login`). There are no passwords, cookies or tokens in the code. Every script:

- takes screenshots of each step (into `shots/`) so you can see what happened,
- refuses to act if Studio shows a different channel than the one you configured (it never switches channels),
- supports a dry run where it makes sense (`related.js` and `publish.js` without `--save`; `upload.js --stop STAGE`).

Studio's HTML changes from time to time; when a selector breaks, the screenshot of the failing step shows where.

## Setup

Requirements: Node 18+, Python 3.9+, Chrome or Chromium.

```bash
npm install
pip install -r api/requirements.txt

export YTSA_CHANNEL_ID=UCxxxxxxxxxxxxxxxxxxxxxx      # your channel id (Studio > Settings > Channel > Advanced)
export YTSA_CHANNEL_NAME="My Channel"                # optional: scripts stop if Studio shows another channel
# optional: YTSA_PROFILE_DIR, YTSA_CHROME, YTSA_SHOTS_DIR, YTSA_HEADLESS=0, YTSA_VIDEO_LANGUAGE, YTSA_SECRETS

npm run login                                       # sign in to Studio once in the window that opens, then close it
```

For the API: create an OAuth client of type *Desktop app* in Google Cloud Console, enable *YouTube Data API v3*,
save the JSON as `secrets/client_secret.json` and run `python api/authorize.py`.

## Usage

```bash
# Official API
python api/youtube_api.py channel
python api/youtube_api.py upload --video short.mp4 --title "My Short #Shorts" --description-file desc.txt --tags "a,b" --publish-at 2026-01-31T16:00:00Z
python api/youtube_api.py captions --video-id VIDEO_ID --file out/my-short.es.srt --language es --name "Español"

# Studio (no quota)
node studio/upload.js short.mp4 examples/meta.example.json          # last line is JSON with the new video id
node studio/related.js SHORT_ID "Title of my long video" --save
node studio/publish.js VIDEO_ID --save
node studio/captions.js VIDEO_ID out/my-short.en.srt English --default
node studio/captions.js VIDEO_ID out/my-short.es.srt Spanish
node studio/status.js VIDEO_ID OTHER_ID
node studio/list-shorts.js

# Captions in several languages
python captions/make_srt.py cues examples/words.example.json cues.en.json
#   translate the cues: one line per cue, e.g. examples/es.json
python captions/make_srt.py srt cues.en.json out/my-short examples/es.json
scripts/captions_fallback.sh VIDEO_ID out my-short en es
```

When several jobs may run at once (cron, a queue), wrap Studio scripts in `studio/with-lock.sh`.
Chromium allows only one process per profile.

## Responsible use

- Use it only on channels you own or manage, and keep a human in the loop for what gets published.
- Prefer the official API whenever it can do the job. YouTube's Terms of Service restrict automated access to the
  site, so the Studio scripts are a fallback for your own account, used at your own risk.
- Keep `profile/` and `secrets/` private. They are in `.gitignore` because they give full access to your channel.

## License

MIT
