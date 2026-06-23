#!/bin/bash
SCRIPT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
mkdir -p "$SCRIPT_DIR/config"
API_KEY_FILE="$SCRIPT_DIR/config/api_key.txt"
echo "Paste your new AinaibaHub API Key, then press Enter."
printf "New API Key: "
IFS= read -r NEW_XAI_API_KEY
if [ -z "$NEW_XAI_API_KEY" ]; then
  echo "API Key cannot be empty."
  exit 1
fi
printf '%s\n' "$NEW_XAI_API_KEY" > "$API_KEY_FILE"
chmod 600 "$API_KEY_FILE" 2>/dev/null || true
echo "New API Key saved."
