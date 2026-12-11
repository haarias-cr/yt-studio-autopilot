"""authorize.py: one-time OAuth sign-in for the official YouTube Data API v3.

1. In Google Cloud Console create an OAuth client of type "Desktop app" and enable "YouTube Data API v3".
2. Save its JSON as secrets/client_secret.json (or point YTSA_SECRETS to another folder).
3. Run:  python api/authorize.py [--account NAME]
   A browser opens; pick the Google account and the channel. The token is saved as secrets/token_<NAME>.json.
   Use a different --account per channel. Tokens are never printed; keep the secrets folder out of git.
"""
import argparse, os
from pathlib import Path

from google_auth_oauthlib.flow import InstalledAppFlow

SCOPES = ["https://www.googleapis.com/auth/youtube.upload", "https://www.googleapis.com/auth/youtube.readonly",
          "https://www.googleapis.com/auth/youtube.force-ssl"]  # force-ssl is needed for captions


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--account", default="default")
    a = ap.parse_args()
    secrets = Path(os.environ.get("YTSA_SECRETS", Path(__file__).resolve().parent.parent / "secrets"))
    flow = InstalledAppFlow.from_client_secrets_file(str(secrets / "client_secret.json"), SCOPES)
    creds = flow.run_local_server(port=0, prompt="consent")
    token = secrets / f"token_{a.account}.json"
    token.write_text(creds.to_json(), encoding="utf-8")
    try:
        token.chmod(0o600)
    except OSError:
        pass
    print(f"saved {token.name}")


if __name__ == "__main__":
    main()
