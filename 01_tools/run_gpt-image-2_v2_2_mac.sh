#!/bin/bash

set -u

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
CONFIG_DIR="$ROOT_DIR/config"
HISTORY_DIR="$ROOT_DIR/history"
TEMP_DIR="$ROOT_DIR/temp"
PROMPT_FILES_DIR="$ROOT_DIR/prompt_files"
HISTORY_PROMPT_FILES_DIR="$HISTORY_DIR/prompt_files"
OUTPUTS_DIR="$ROOT_DIR/outputs"
API_KEY_FILE="$CONFIG_DIR/api_key.txt"
LAST_PROMPT_FILE="$CONFIG_DIR/last_prompt.txt"
CURRENT_PROMPT_FILE="$TEMP_DIR/current_prompt.txt"
SESSION_REFERENCES_FILE="$TEMP_DIR/session_references.txt"

WORK_MODE="t2i"
RATIO_LABEL="1:1"
IMAGE_SIZE="2880x2880"

ensure_dirs() {
  mkdir -p "$CONFIG_DIR" "$HISTORY_DIR" "$TEMP_DIR" "$PROMPT_FILES_DIR" "$HISTORY_PROMPT_FILES_DIR" "$OUTPUTS_DIR"
}

trim_file_content() {
  local file_path="$1"
  perl -0pe 's/^\xEF\xBB\xBF//; s/\A[\s\r\n]+//; s/[\s\r\n]+\z//' "$file_path"
}

load_api_key() {
  if [ -f "$API_KEY_FILE" ]; then
    XAI_API_KEY="$(trim_file_content "$API_KEY_FILE")"
    if [ -n "${XAI_API_KEY:-}" ]; then
      export XAI_API_KEY
      echo "API Key loaded from config/api_key.txt"
      return
    fi
  fi

  echo "First run: paste your AinaibaHub API Key, then press Enter."
  printf "API Key: "
  IFS= read -r XAI_API_KEY
  if [ -z "$XAI_API_KEY" ]; then
    echo "ERROR: API Key cannot be empty."
    exit 1
  fi
  printf '%s\n' "$XAI_API_KEY" > "$API_KEY_FILE"
  chmod 600 "$API_KEY_FILE" 2>/dev/null || true
  export XAI_API_KEY
  echo "API Key saved."
}

ensure_node() {
  if ! command -v node >/dev/null 2>&1; then
    echo "ERROR: Node.js is not installed."
    echo "Install Node.js 18+ first, then run this script again."
    exit 1
  fi
}

open_text_editor() {
  local target_file="$1"

  if [ -n "${PROMPT_EDITOR:-}" ] && command -v "$PROMPT_EDITOR" >/dev/null 2>&1; then
    "$PROMPT_EDITOR" "$target_file"
    return
  fi

  if command -v code >/dev/null 2>&1; then
    code -w "$target_file"
    return
  fi

  if command -v open >/dev/null 2>&1; then
    open -W -t "$target_file"
    return
  fi

  nano "$target_file"
}

file_has_content() {
  [ -f "$1" ] && [ -n "$(tr -d '\r\n\t ' < "$1")" ]
}

choose_mode() {
  while true; do
    echo
    echo "================================"
    echo "Select mode"
    echo "1 = Text to Image"
    echo "2 = Image to Image"
    echo "================================"
    printf "Choose 1 or 2: "
    IFS= read -r mode_choice

    case "$mode_choice" in
      1)
        WORK_MODE="t2i"
        rm -f "$SESSION_REFERENCES_FILE"
        return
        ;;
      2)
        WORK_MODE="i2i"
        setup_images
        return
        ;;
      *)
        echo "Invalid input. Please choose again."
        ;;
    esac
  done
}

setup_images() {
  rm -f "$SESSION_REFERENCES_FILE"

  echo
  echo "Input image paths one by one."
  echo "You can drag files into Terminal and press Enter."
  echo "Type 0 or done or end to finish."
  echo

  while true; do
    printf "Image path or 0 to finish: "
    IFS= read -r one_image

    local one_image_lower
    one_image_lower="$(printf '%s' "$one_image" | tr '[:upper:]' '[:lower:]')"

    case "$one_image_lower" in
      ""|0|done|end|finish)
        break
        ;;
    esac

    local clean_image
    clean_image="${one_image%\"}"
    clean_image="${clean_image#\"}"
    clean_image="${clean_image%\'}"
    clean_image="${clean_image#\'}"

    if [ ! -f "$clean_image" ]; then
      echo
      echo "Skipped. This is not a valid file path:"
      echo "$clean_image"
      echo
      continue
    fi

    printf '%s\n' "$clean_image" >> "$SESSION_REFERENCES_FILE"
    echo "Added image."
  done

  echo
  if [ -f "$SESSION_REFERENCES_FILE" ]; then
    echo "Images added this round:"
    cat "$SESSION_REFERENCES_FILE"
  else
    echo "No image added. Switch to Text to Image mode."
    WORK_MODE="t2i"
  fi
}

choose_size() {
  echo
  echo "================================"
  echo "Select output size - GPT-image-2 MAX"
  echo "================================"
  echo " 1 = 1:1   2880x2880"
  echo " 2 = 2:3   2336x3504"
  echo " 3 = 3:2   3504x2336"
  echo " 4 = 3:4   2448x3264"
  echo " 5 = 4:3   3264x2448"
  echo " 6 = 9:16  2160x3840"
  echo " 7 = 16:9  3840x2160"
  echo " 8 = 4:5   2560x3200"
  echo " 9 = 5:4   3200x2560"
  echo "10 = 2:1   3840x1920"
  echo "11 = 1:2   1920x3840"
  echo "12 = 3:5   2208x3680"
  echo "13 = 5:3   3680x2208"
  echo "14 = 2:5   1536x3840"
  echo "15 = 5:2   3840x1536"
  echo "16 = Custom size"
  echo
  echo "Press Enter = 1:1"
  printf "Size choice: "
  IFS= read -r ratio_choice

  [ -z "$ratio_choice" ] && ratio_choice="1"

  case "$ratio_choice" in
    1) RATIO_LABEL="1:1"; IMAGE_SIZE="2880x2880" ;;
    2) RATIO_LABEL="2:3"; IMAGE_SIZE="2336x3504" ;;
    3) RATIO_LABEL="3:2"; IMAGE_SIZE="3504x2336" ;;
    4) RATIO_LABEL="3:4"; IMAGE_SIZE="2448x3264" ;;
    5) RATIO_LABEL="4:3"; IMAGE_SIZE="3264x2448" ;;
    6) RATIO_LABEL="9:16"; IMAGE_SIZE="2160x3840" ;;
    7) RATIO_LABEL="16:9"; IMAGE_SIZE="3840x2160" ;;
    8) RATIO_LABEL="4:5"; IMAGE_SIZE="2560x3200" ;;
    9) RATIO_LABEL="5:4"; IMAGE_SIZE="3200x2560" ;;
    10) RATIO_LABEL="2:1"; IMAGE_SIZE="3840x1920" ;;
    11) RATIO_LABEL="1:2"; IMAGE_SIZE="1920x3840" ;;
    12) RATIO_LABEL="3:5"; IMAGE_SIZE="2208x3680" ;;
    13) RATIO_LABEL="5:3"; IMAGE_SIZE="3680x2208" ;;
    14) RATIO_LABEL="2:5"; IMAGE_SIZE="1536x3840" ;;
    15) RATIO_LABEL="5:2"; IMAGE_SIZE="3840x1536" ;;
    16)
      echo "Type custom size, for example 1200x1600"
      echo "Rule: max edge 3840, both edges should be multiples of 16, ratio <= 3:1"
      printf "Custom size: "
      IFS= read -r IMAGE_SIZE
      RATIO_LABEL="custom"
      ;;
    *)
      echo "Invalid input. Use default 1:1."
      RATIO_LABEL="1:1"
      IMAGE_SIZE="2880x2880"
      ;;
  esac

  export WORK_MODE RATIO_LABEL IMAGE_SIZE

  echo
  echo "Current mode: $WORK_MODE"
  echo "Ratio: $RATIO_LABEL"
  echo "Size: $IMAGE_SIZE"
}

choose_prompt() {
  rm -f "$CURRENT_PROMPT_FILE"

  while true; do
    echo
    echo "================================"
    echo "Select prompt mode"
    echo "1 = Reuse last prompt"
    echo "2 = Type short one-line prompt in console"
    echo "3 = Edit last prompt in editor"
    echo "4 = Write new long prompt in editor  [Recommended]"
    echo "5 = Load prompt from a txt file"
    echo "================================"

    if file_has_content "$LAST_PROMPT_FILE"; then
      echo
      echo "Last prompt exists."
      echo "The program will only preview part of it on screen."
    else
      echo
      echo "No last prompt yet."
    fi

    printf "Prompt mode 1/2/3/4/5: "
    IFS= read -r prompt_mode

    case "$prompt_mode" in
      1)
        if file_has_content "$LAST_PROMPT_FILE"; then
          cp "$LAST_PROMPT_FILE" "$CURRENT_PROMPT_FILE"
          return
        fi
        echo "No last prompt. Choose 2 or 4 or 5."
        ;;
      2)
        echo
        echo "Type a SHORT one-line prompt, then press Enter."
        echo "For long prompts, use mode 4 or 5."
        printf "Prompt: "
        IFS= read -r one_line_prompt
        if [ -z "$one_line_prompt" ]; then
          echo "Prompt cannot be empty."
        else
          printf '%s\n' "$one_line_prompt" > "$CURRENT_PROMPT_FILE"
          return
        fi
        ;;
      3)
        [ -f "$LAST_PROMPT_FILE" ] || : > "$LAST_PROMPT_FILE"
        cp "$LAST_PROMPT_FILE" "$CURRENT_PROMPT_FILE"
        echo "Editor will open. Edit, save, then close it."
        open_text_editor "$CURRENT_PROMPT_FILE"
        if file_has_content "$CURRENT_PROMPT_FILE"; then
          return
        fi
        echo "Prompt is empty."
        ;;
      4)
        : > "$CURRENT_PROMPT_FILE"
        echo "Editor will open. Write your LONG prompt, save, then close it."
        open_text_editor "$CURRENT_PROMPT_FILE"
        if file_has_content "$CURRENT_PROMPT_FILE"; then
          return
        fi
        echo "Prompt is empty."
        ;;
      5)
        echo
        echo "Input a txt file path. You can drag it into Terminal."
        printf "TXT file path: "
        IFS= read -r prompt_file_path
        prompt_file_path="${prompt_file_path%\"}"
        prompt_file_path="${prompt_file_path#\"}"
        prompt_file_path="${prompt_file_path%\'}"
        prompt_file_path="${prompt_file_path#\'}"
        if [ -z "$prompt_file_path" ]; then
          echo "File path is empty."
        elif [ ! -f "$prompt_file_path" ]; then
          echo "File not found."
        else
          cp "$prompt_file_path" "$CURRENT_PROMPT_FILE"
          if file_has_content "$CURRENT_PROMPT_FILE"; then
            return
          fi
          echo "Prompt file is empty."
        fi
        ;;
      *)
        echo "Invalid input. Choose again."
        ;;
    esac
  done
}

run_generate() {
  echo
  (cd "$ROOT_DIR" && node generate-image-unified-mode.js)
}

next_action() {
  while true; do
    echo
    echo "================================"
    echo "Next action"
    echo "1 = Continue current mode"
    echo "2 = Switch to Text to Image"
    echo "3 = Switch to Image to Image"
    echo "4 = Open history folder"
    echo "5 = Open outputs folder"
    echo "6 = Open prompt_files folder"
    echo "7 = Exit"
    echo "================================"
    printf "Choose 1/2/3/4/5/6/7: "
    IFS= read -r next_choice

    case "$next_choice" in
      1)
        return 0
        ;;
      2)
        WORK_MODE="t2i"
        export WORK_MODE
        rm -f "$SESSION_REFERENCES_FILE"
        return 0
        ;;
      3)
        WORK_MODE="i2i"
        export WORK_MODE
        setup_images
        return 0
        ;;
      4)
        open "$HISTORY_DIR"
        ;;
      5)
        open "$OUTPUTS_DIR"
        ;;
      6)
        open "$HISTORY_PROMPT_FILES_DIR"
        ;;
      7)
        return 1
        ;;
      *)
        echo "Invalid input. Choose again."
        ;;
    esac
  done
}

main() {
  cd "$ROOT_DIR" || exit 1

  echo "=========================================================="
  echo "AinaibaHub GPT Image 2 - Unified Mode v2.2"
  echo "Long Prompt Optimized + History + Prompt Reuse"
  echo "macOS Launcher"
  echo "=========================================================="

  ensure_dirs
  ensure_node
  load_api_key
  choose_mode

  while true; do
    choose_size
    choose_prompt
    run_generate
    if ! next_action; then
      break
    fi
  done

  echo
  echo "Finished. Run this script again next time."
}

main "$@"
