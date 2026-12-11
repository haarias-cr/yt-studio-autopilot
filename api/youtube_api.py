"""youtube_api.py: upload videos and captions with the official YouTube Data API v3 (no third parties).

Credentials: secrets/client_secret.json + secrets/token_<account>.json made by api/authorize.py
(YTSA_SECRETS can point to another folder). The token refreshes itself and is never printed.

  python api/youtube_api.py [--account NAME] channel     -> confirms which channel the token points to
  python api/youtube_api.py upload --video X.mp4 --title "..." [--description-file D.txt | --description "..."]
        [--tags "a,b,c"] [--thumbnail T.jpg] [--privacy private|unlisted|public] [--publish-at 2026-01-31T16:00:00Z]
        [--category 28] [--synthetic] [--language en] [--made-for-kids]
  python api/youtube_api.py captions --video-id ID --file F.srt --language es [--name "Español"]

Without --privacy uploads are private. With --publish-at the video is uploaded private and YouTube makes it public then.
Quota: an upload costs about 1600 units and a caption track about 400, out of a default 10000 per day.
When the quota runs out, studio/captions.js uploads captions through YouTube Studio instead.
"""
import argparse, http.client, json, os, random, sys, time
from pathlib import Path

import httplib2
from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from googleapiclient.discovery import build
from googleapiclient.errors import HttpError
from googleapiclient.http import MediaFileUpload

SECRETS = Path(os.environ.get("YTSA_SECRETS", Path(__file__).resolve().parent.parent / "secrets"))
TOKEN = SECRETS / "token_default.json"
SCOPES = ["https://www.googleapis.com/auth/youtube.upload", "https://www.googleapis.com/auth/youtube.readonly",
          "https://www.googleapis.com/auth/youtube.force-ssl"]  # force-ssl: captions
httplib2.RETRIES = 1
RETRIABLE_STATUS = (500, 502, 503, 504)
RETRIABLE_EXC = (httplib2.HttpLib2Error, OSError, http.client.NotConnected, http.client.IncompleteRead, http.client.ImproperConnectionState,
                 http.client.CannotSendRequest, http.client.CannotSendHeader, http.client.ResponseNotReady, http.client.BadStatusLine)
MAX_RETRIES = 10


def service():
    if not TOKEN.exists():
        sys.exit(f"Missing {TOKEN.name}: run api/authorize.py first.")
    creds = Credentials.from_authorized_user_file(str(TOKEN))
    if not creds.valid:
        if creds.expired and creds.refresh_token:
            creds.refresh(Request())
            TOKEN.write_text(creds.to_json(), encoding="utf-8"); TOKEN.chmod(0o600)
        else:
            sys.exit("The token is not valid: run api/authorize.py again.")
    return build("youtube", "v3", credentials=creds, cache_discovery=False)


def channel():
    r = service().channels().list(part="snippet,statistics", mine=True).execute()
    for c in r.get("items", []):
        s = c["statistics"]
        print(f"{c['id']} · {c['snippet']['title']} · {s.get('subscriberCount')} subscribers · {s.get('videoCount')} videos")


def _resumable(req):
    response, error, attempt = None, None, 0
    while response is None:
        try:
            status, response = req.next_chunk()
            if status:
                print(f"  uploading… {int(status.progress() * 100)} %", flush=True)
        except HttpError as e:
            if e.resp.status in RETRIABLE_STATUS:
                error = f"HTTP {e.resp.status}"
            else:
                raise
        except RETRIABLE_EXC as e:
            error = f"{type(e).__name__}: {e}"
        if error:
            attempt += 1
            if attempt > MAX_RETRIES:
                sys.exit(f"✗ upload aborted after {MAX_RETRIES} retries ({error})")
            wait = random.random() * (2 ** attempt)
            print(f"  retry {attempt} in {wait:.1f} s ({error})", flush=True)
            time.sleep(wait); error = None
    return response


def upload(a):
    yt = service()
    me = yt.channels().list(part="snippet", mine=True).execute().get("items", [])
    print(f"→ target channel: {me[0]['snippet']['title'] if me else '?'}", flush=True)
    desc = Path(a.description_file).read_text(encoding="utf-8") if a.description_file else (a.description or "")
    priv = "private" if a.publish_at else (a.privacy or "private")
    body = {"snippet": {"title": a.title[:100], "description": desc[:5000], "categoryId": str(a.category), "defaultLanguage": a.language,
                        "defaultAudioLanguage": a.language},
            "status": {"privacyStatus": priv, "selfDeclaredMadeForKids": bool(a.made_for_kids), "containsSyntheticMedia": bool(a.synthetic)}}
    tags = [t.strip() for t in (a.tags or "").split(",") if t.strip()]
    if tags:
        body["snippet"]["tags"] = tags
    if a.publish_at:
        body["status"]["publishAt"] = a.publish_at
    media = MediaFileUpload(a.video, chunksize=16 * 1024 * 1024, resumable=True, mimetype="video/*")
    print(f"→ uploading {a.video} ({Path(a.video).stat().st_size / 1e6:.0f} MB) · {priv}" + (f" · public at {a.publish_at}" if a.publish_at else ""), flush=True)
    r = _resumable(yt.videos().insert(part="snippet,status", body=body, media_body=media))
    vid = r["id"]
    print(f"✓ video {vid} · https://www.youtube.com/watch?v={vid} · {r['status'].get('uploadStatus')}", flush=True)
    if a.thumbnail:
        try:
            yt.thumbnails().set(videoId=vid, media_body=MediaFileUpload(a.thumbnail)).execute()
            print("✓ thumbnail set", flush=True)
        except HttpError as e:
            print(f"⚠ thumbnail not set ({e.resp.status}): custom thumbnails need a phone-verified channel (youtube.com/verify)", flush=True)
    print(json.dumps({"id": vid, "url": f"https://www.youtube.com/watch?v={vid}", "privacy": priv, "publishAt": a.publish_at}))
    return vid


def captions(a):
    """Upload an .srt caption track to a video (needs the youtube.force-ssl scope)."""
    yt = service()
    body = {"snippet": {"videoId": a.video_id, "language": a.language, "name": a.name or "", "isDraft": False}}
    r = yt.captions().insert(part="snippet", body=body,
                             media_body=MediaFileUpload(a.file, mimetype="application/octet-stream")).execute()
    print(f"✓ captions {a.language} · {r['id']}")


def main():
    global TOKEN
    ap = argparse.ArgumentParser(prog="youtube_api.py")
    ap.add_argument("--account", default="default", help="token name used with api/authorize.py --account")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("channel")
    s = sub.add_parser("upload")
    s.add_argument("--video", required=True); s.add_argument("--title", required=True)
    s.add_argument("--description"); s.add_argument("--description-file")
    s.add_argument("--tags"); s.add_argument("--thumbnail")
    s.add_argument("--privacy", choices=["private", "unlisted", "public"]); s.add_argument("--publish-at")
    s.add_argument("--category", default=28, type=int); s.add_argument("--synthetic", action="store_true"); s.add_argument("--language", default="en")
    s.add_argument("--made-for-kids", action="store_true")
    c = sub.add_parser("captions")
    c.add_argument("--video-id", required=True); c.add_argument("--file", required=True)
    c.add_argument("--language", required=True); c.add_argument("--name")
    a = ap.parse_args()
    TOKEN = SECRETS / f"token_{a.account}.json"
    {"channel": channel, "upload": lambda: upload(a), "captions": lambda: captions(a)}[a.cmd]()


if __name__ == "__main__":
    main()
