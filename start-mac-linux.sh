#!/bin/sh
# SHANTI NAGAR — start the local server (Mac / Linux).
# Double-clicking index.html will NOT work; use this script instead,
# then open http://localhost:8080 in a browser.
# Phone on the same Wi-Fi: http://<this-PC-IP>:8080
cd "$(dirname "$0")" || exit 1
node tools/serve.mjs
