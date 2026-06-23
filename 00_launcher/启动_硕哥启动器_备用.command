#!/bin/bash
SCRIPT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$SCRIPT_DIR" || exit 1
bash "./01_tools/run_gpt-image-2_v2_2_mac.sh"
