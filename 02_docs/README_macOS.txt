AinaibaHub GPT Image 2 - macOS Quick Start

1. Install Node.js 18 or newer.
2. Double-click:
   00_launcher/启动器.command
   or
   00_launcher/启动器_web.command   (Cross-platform GUI panel)

If macOS blocks the script the first time:
- Right click the .command file and choose Open
- Or run this once in Terminal:
  chmod +x 00_launcher/*.command 01_tools/*.command 01_tools/run_gpt-image-2_v2_2_mac.sh

You can also run from Terminal:
- npm run mac
- npm run web

Main features on macOS:
- Text to Image
- Image to Image
- Reuse last prompt
- Edit long prompt in a text editor
- History and output folders can be opened directly

Files:
- API key: config/api_key.txt
- Last prompt: config/last_prompt.txt
- Outputs: outputs/
- History: history/
- Full prompt copies: history/prompt_files/
