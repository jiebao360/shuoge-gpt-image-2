#!/bin/bash
SCRIPT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
mkdir -p "$SCRIPT_DIR/history/prompt_files"
open "$SCRIPT_DIR/history/prompt_files"
