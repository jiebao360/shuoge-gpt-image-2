#!/bin/bash
ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR" || exit 1
mkdir -p ./temp
nohup node ./00_launcher/web_gui_server.mjs > ./temp/web_gui_server.log 2>&1 &
