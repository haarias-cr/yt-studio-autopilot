#!/bin/bash
# with-lock.sh COMMAND...  -> run a browser job under one lock file.
# Chromium allows one process per profile, so run every Studio script through this when jobs can overlap (cron, queues):
#   studio/with-lock.sh node studio/status.js VIDEO_ID
exec flock -w 900 "$(dirname "$(readlink -f "$0")")/.browser.lock" "$@"
