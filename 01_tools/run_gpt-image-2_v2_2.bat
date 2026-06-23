@echo off
chcp 65001 > nul
cd /d "%~dp0.."
setlocal enabledelayedexpansion

echo ==========================================================
echo AinaibaHub GPT Image 2 - Unified Mode v2.2
echo Long Prompt Optimized + History + Prompt Reuse
echo ==========================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo ERROR: Node.js is not installed.
  pause
  exit /b 1
)

if not exist config mkdir config
if not exist history mkdir history
if not exist temp mkdir temp
if not exist prompt_files mkdir prompt_files

if exist config\api_key.txt (
  set /p XAI_API_KEY=<config\api_key.txt
  echo API Key loaded from config\api_key.txt
) else (
  echo First run: paste your AinaibaHub API Key, then press Enter.
  set /p XAI_API_KEY=API Key: 
  echo %XAI_API_KEY%>config\api_key.txt
  echo API Key saved.
)

:SELECT_MODE
echo.
echo ================================
echo Select mode
echo 1 = Text to Image
echo 2 = Image to Image
echo ================================
set /p MODE_CHOICE=Choose 1 or 2: 

if "!MODE_CHOICE!"=="1" (
  set "WORK_MODE=t2i"
  if exist temp\session_references.txt del temp\session_references.txt
  goto GENERATE_LOOP
)

if "!MODE_CHOICE!"=="2" (
  set "WORK_MODE=i2i"
  goto SETUP_IMAGES
)

echo Invalid input. Please choose again.
goto SELECT_MODE

:SETUP_IMAGES
if exist temp\session_references.txt del temp\session_references.txt

echo.
echo Drag images into this window one by one.
echo Press Enter after each image.
echo To finish adding images, type 0 or done or end.
echo.
set /a IMG_COUNT=0

:DRAG_LOOP
set /p ONE_IMAGE=Image path or 0 to finish: 

if "!ONE_IMAGE!"=="" goto AFTER_DRAG
if /i "!ONE_IMAGE!"=="0" goto AFTER_DRAG
if /i "!ONE_IMAGE!"=="done" goto AFTER_DRAG
if /i "!ONE_IMAGE!"=="end" goto AFTER_DRAG
if /i "!ONE_IMAGE!"=="finish" goto AFTER_DRAG

set "CLEAN_IMAGE=!ONE_IMAGE:"=!"

if not exist "!CLEAN_IMAGE!" (
  echo.
  echo Skipped. This is not a valid file path:
  echo !CLEAN_IMAGE!
  echo Drag an image file, or type 0 to finish.
  echo.
  goto DRAG_LOOP
)

echo !CLEAN_IMAGE!>> temp\session_references.txt
set /a IMG_COUNT+=1
echo Added image !IMG_COUNT!.
goto DRAG_LOOP

:AFTER_DRAG
echo.
if exist temp\session_references.txt (
  echo Images added this round:
  type temp\session_references.txt
) else (
  echo No image added. Switch to Text to Image mode.
  set "WORK_MODE=t2i"
)

:GENERATE_LOOP
echo.
echo ================================
echo Select output size - GPT-image-2 MAX
echo ================================
echo  1 = 1:1   2880x2880
echo  2 = 2:3   2336x3504
echo  3 = 3:2   3504x2336
echo  4 = 3:4   2448x3264
echo  5 = 4:3   3264x2448
echo  6 = 9:16  2160x3840
echo  7 = 16:9  3840x2160
echo  8 = 4:5   2560x3200
echo  9 = 5:4   3200x2560
echo 10 = 2:1   3840x1920
echo 11 = 1:2   1920x3840
echo 12 = 3:5   2208x3680
echo 13 = 5:3   3680x2208
echo 14 = 2:5   1536x3840
echo 15 = 5:2   3840x1536
echo 16 = Custom size
echo.
echo Press Enter = 1:1
set /p RATIO_CHOICE=Size choice: 

if "!RATIO_CHOICE!"=="" set "RATIO_CHOICE=1"

if "!RATIO_CHOICE!"=="1" (
  set "RATIO_LABEL=1:1"
  set "IMAGE_SIZE=2880x2880"
) else if "!RATIO_CHOICE!"=="2" (
  set "RATIO_LABEL=2:3"
  set "IMAGE_SIZE=2336x3504"
) else if "!RATIO_CHOICE!"=="3" (
  set "RATIO_LABEL=3:2"
  set "IMAGE_SIZE=3504x2336"
) else if "!RATIO_CHOICE!"=="4" (
  set "RATIO_LABEL=3:4"
  set "IMAGE_SIZE=2448x3264"
) else if "!RATIO_CHOICE!"=="5" (
  set "RATIO_LABEL=4:3"
  set "IMAGE_SIZE=3264x2448"
) else if "!RATIO_CHOICE!"=="6" (
  set "RATIO_LABEL=9:16"
  set "IMAGE_SIZE=2160x3840"
) else if "!RATIO_CHOICE!"=="7" (
  set "RATIO_LABEL=16:9"
  set "IMAGE_SIZE=3840x2160"
) else if "!RATIO_CHOICE!"=="8" (
  set "RATIO_LABEL=4:5"
  set "IMAGE_SIZE=2560x3200"
) else if "!RATIO_CHOICE!"=="9" (
  set "RATIO_LABEL=5:4"
  set "IMAGE_SIZE=3200x2560"
) else if "!RATIO_CHOICE!"=="10" (
  set "RATIO_LABEL=2:1"
  set "IMAGE_SIZE=3840x1920"
) else if "!RATIO_CHOICE!"=="11" (
  set "RATIO_LABEL=1:2"
  set "IMAGE_SIZE=1920x3840"
) else if "!RATIO_CHOICE!"=="12" (
  set "RATIO_LABEL=3:5"
  set "IMAGE_SIZE=2208x3680"
) else if "!RATIO_CHOICE!"=="13" (
  set "RATIO_LABEL=5:3"
  set "IMAGE_SIZE=3680x2208"
) else if "!RATIO_CHOICE!"=="14" (
  set "RATIO_LABEL=2:5"
  set "IMAGE_SIZE=1536x3840"
) else if "!RATIO_CHOICE!"=="15" (
  set "RATIO_LABEL=5:2"
  set "IMAGE_SIZE=3840x1536"
) else if "!RATIO_CHOICE!"=="16" (
  echo Type custom size, for example 1200x1600
  echo Rule: max edge 3840, both edges must be multiples of 16, ratio <= 3:1
  set /p IMAGE_SIZE=Custom size: 
  set "RATIO_LABEL=custom"
) else (
  echo Invalid input. Use default 1:1.
  set "RATIO_LABEL=1:1"
  set "IMAGE_SIZE=2880x2880"
)

echo.
echo Current mode: !WORK_MODE!
echo Ratio: !RATIO_LABEL!
echo Size: !IMAGE_SIZE!

:CHOOSE_PROMPT
if exist temp\current_prompt.txt del temp\current_prompt.txt

echo.
echo ================================
echo Select prompt mode
echo 1 = Reuse last prompt
echo 2 = Type short one-line prompt in console
echo 3 = Edit last prompt in Notepad
echo 4 = Write new long prompt in Notepad  [Recommended]
echo 5 = Load prompt from a txt file
echo ================================

if exist config\last_prompt.txt (
  echo.
  echo Last prompt exists.
  echo The program will only preview part of it on screen.
) else (
  echo.
  echo No last prompt yet.
)

set /p PROMPT_MODE=Prompt mode 1/2/3/4/5: 

if "!PROMPT_MODE!"=="1" (
  if exist config\last_prompt.txt (
    copy /y config\last_prompt.txt temp\current_prompt.txt >nul
    goto RUN_GENERATE
  ) else (
    echo No last prompt. Choose 2 or 4 or 5.
    goto CHOOSE_PROMPT
  )
)

if "!PROMPT_MODE!"=="2" (
  echo.
  echo Type a SHORT one-line prompt, then press Enter.
  echo For long Chinese prompt, please use mode 4 or 5.
  set /p ONE_LINE_PROMPT=Prompt: 
  if "!ONE_LINE_PROMPT!"=="" (
    echo Prompt cannot be empty.
    goto CHOOSE_PROMPT
  )
  echo !ONE_LINE_PROMPT!> temp\current_prompt.txt
  goto RUN_GENERATE
)

if "!PROMPT_MODE!"=="3" (
  if not exist config\last_prompt.txt (
    type nul > config\last_prompt.txt
  )
  copy /y config\last_prompt.txt temp\current_prompt.txt >nul
  echo Notepad will open. Edit, save, then close Notepad.
  notepad temp\current_prompt.txt
  for %%A in (temp\current_prompt.txt) do if %%~zA==0 (
    echo Prompt is empty.
    goto CHOOSE_PROMPT
  )
  goto RUN_GENERATE
)

if "!PROMPT_MODE!"=="4" (
  type nul > temp\current_prompt.txt
  echo Notepad will open. Write your LONG prompt there, save, then close Notepad.
  notepad temp\current_prompt.txt
  for %%A in (temp\current_prompt.txt) do if %%~zA==0 (
    echo Prompt is empty.
    goto CHOOSE_PROMPT
  )
  goto RUN_GENERATE
)

if "!PROMPT_MODE!"=="5" (
  echo.
  echo Drag a txt file into this window, then press Enter.
  set /p PROMPT_FILE_PATH=TXT file path: 
  set "CLEAN_PROMPT_FILE=!PROMPT_FILE_PATH:"=!"
  if "!CLEAN_PROMPT_FILE!"=="" (
    echo File path is empty.
    goto CHOOSE_PROMPT
  )
  if not exist "!CLEAN_PROMPT_FILE!" (
    echo File not found.
    goto CHOOSE_PROMPT
  )
  copy /y "!CLEAN_PROMPT_FILE!" temp\current_prompt.txt >nul
  for %%A in (temp\current_prompt.txt) do if %%~zA==0 (
    echo Prompt file is empty.
    goto CHOOSE_PROMPT
  )
  goto RUN_GENERATE
)

echo Invalid input. Choose again.
goto CHOOSE_PROMPT

:RUN_GENERATE
echo.
node generate-image-unified-mode.js

echo.
echo ================================
echo Next action
echo 1 = Continue current mode
echo 2 = Switch to Text to Image
echo 3 = Switch to Image to Image
echo 4 = Open history folder
echo 5 = Open outputs folder
echo 6 = Open prompt_files folder
echo 7 = Exit
echo ================================
set /p NEXT_ACTION=Choose 1/2/3/4/5/6/7: 

if "!NEXT_ACTION!"=="1" goto GENERATE_LOOP

if "!NEXT_ACTION!"=="2" (
  set "WORK_MODE=t2i"
  if exist temp\session_references.txt del temp\session_references.txt
  goto GENERATE_LOOP
)

if "!NEXT_ACTION!"=="3" (
  set "WORK_MODE=i2i"
  goto SETUP_IMAGES
)

if "!NEXT_ACTION!"=="4" (
  start "" "%cd%\history"
  goto GENERATE_LOOP
)

if "!NEXT_ACTION!"=="5" (
  if not exist outputs mkdir outputs
  start "" "%cd%\outputs"
  goto GENERATE_LOOP
)

if "!NEXT_ACTION!"=="6" (
  start "" "%cd%\history\prompt_files"
  goto GENERATE_LOOP
)

if "!NEXT_ACTION!"=="7" goto END

echo Invalid input. Choose again.
goto GENERATE_LOOP

:END
echo.
echo Finished. You can run this file again next time.
echo.
pause

