Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$ErrorActionPreference = "Stop"
[System.Windows.Forms.Application]::SetUnhandledExceptionMode([System.Windows.Forms.UnhandledExceptionMode]::CatchException)
[System.Windows.Forms.Application]::add_ThreadException({
  param($sender, $eventArgs)
  [System.Windows.Forms.MessageBox]::Show($eventArgs.Exception.Message, "界面错误") | Out-Null
})
$AppDir = (Resolve-Path (Join-Path $PSScriptRoot ".." )).Path
$script:Mode = "t2i"
$script:PromptMode = "新增长提示词"
$script:RatioLabel = "1:1"
$script:ImageSize = "2880x2880"
$script:ReferenceFiles = New-Object System.Collections.Generic.List[string]
$script:LastOutputPath = ""

$Bg = [System.Drawing.Color]::FromArgb(16, 17, 19)
$Panel = [System.Drawing.Color]::FromArgb(24, 25, 28)
$Panel2 = [System.Drawing.Color]::FromArgb(31, 32, 36)
$Line = [System.Drawing.Color]::FromArgb(55, 57, 64)
$Text = [System.Drawing.Color]::FromArgb(244, 241, 232)
$Muted = [System.Drawing.Color]::FromArgb(169, 166, 155)
$Accent = [System.Drawing.Color]::FromArgb(255, 207, 90)
$AccentSoft = [System.Drawing.Color]::FromArgb(58, 49, 29)

function Ensure-AppFolders {
  foreach ($name in @("config", "history", "outputs", "temp", "prompt_files")) {
    $path = Join-Path $AppDir $name
    if (-not (Test-Path -LiteralPath $path)) {
      New-Item -ItemType Directory -Path $path | Out-Null
    }
  }
}

function New-Label($caption, $x, $y, $w, $h, $size = 10, $bold = $false, $color = $script:Text) {
  $label = New-Object System.Windows.Forms.Label
  $label.Text = $caption
  $label.SetBounds($x, $y, $w, $h)
  $style = if ($bold) { [System.Drawing.FontStyle]::Bold } else { [System.Drawing.FontStyle]::Regular }
  $label.Font = New-Object System.Drawing.Font("Microsoft YaHei UI", $size, $style)
  $label.ForeColor = $color
  $label.BackColor = [System.Drawing.Color]::Transparent
  return $label
}

function New-Panel($x, $y, $w, $h) {
  $container = New-Object System.Windows.Forms.Panel
  $container.SetBounds($x, $y, $w, $h)
  $container.BackColor = $script:Panel
  $container.BorderStyle = "FixedSingle"
  return $container
}

function New-Button($caption, $x, $y, $w, $h, $primary = $false) {
  $button = New-Object System.Windows.Forms.Button
  $button.Text = $caption
  $button.SetBounds($x, $y, $w, $h)
  $button.FlatStyle = "Flat"
  $button.FlatAppearance.BorderColor = if ($primary) { $Accent } else { $Line }
  $button.FlatAppearance.MouseOverBackColor = if ($primary) { [System.Drawing.Color]::FromArgb(255, 216, 116) } else { [System.Drawing.Color]::FromArgb(43, 44, 49) }
  $button.BackColor = if ($primary) { $Accent } else { $Panel2 }
  $button.ForeColor = if ($primary) { [System.Drawing.Color]::FromArgb(16, 17, 19) } else { $script:Text }
  $button.Font = New-Object System.Drawing.Font("Microsoft YaHei UI", 10, [System.Drawing.FontStyle]::Bold)
  return $button
}

function Set-ButtonActive($button, $active) {
  if ($active) {
    $button.BackColor = $Accent
    $button.ForeColor = $Bg
    $button.FlatAppearance.BorderColor = $Accent
  } else {
    $button.BackColor = $Panel2
    $button.ForeColor = $Muted
    $button.FlatAppearance.BorderColor = $Line
  }
}

function Set-TileActive($button, $active) {
  if ($active) {
    $button.BackColor = $AccentSoft
    $button.ForeColor = $Accent
    $button.FlatAppearance.BorderColor = $Accent
  } else {
    $button.BackColor = $Panel
    $button.ForeColor = $Text
    $button.FlatAppearance.BorderColor = $Line
  }
}

function Add-Log($message) {
  if ($script:LogBox) {
    $script:LogBox.AppendText($message + [Environment]::NewLine)
    $script:LogBox.SelectionStart = $script:LogBox.TextLength
    $script:LogBox.ScrollToCaret()
  }
}

function Stop-ProgressTimer {
  if ($script:ProgressTimer) {
    try { $script:ProgressTimer.Stop() } catch {}
    try { $script:ProgressTimer.Dispose() } catch {}
    $script:ProgressTimer = $null
  }
}

function Refresh-State {
  $modeText = if ($script:Mode -eq "i2i") { "图生图" } else { "文生图" }
  if ($script:ModeStatus) { $script:ModeStatus.Text = "● 当前：$modeText" }
  if ($script:Summary) {
    $script:Summary.Text = "当前模式        $modeText`r`n尺寸            $($script:RatioLabel) · $($script:ImageSize)`r`n来源            $($script:PromptMode)"
  }
  if ($script:ModeT2I) { Set-ButtonActive $script:ModeT2I ($script:Mode -eq "t2i") }
  if ($script:ModeI2I) { Set-ButtonActive $script:ModeI2I ($script:Mode -eq "i2i") }
  if ($script:TileT2I) { Set-TileActive $script:TileT2I ($script:Mode -eq "t2i") }
  if ($script:TileI2I) { Set-TileActive $script:TileI2I ($script:Mode -eq "i2i") }
}

function Set-Mode($mode) {
  $script:Mode = $mode
  Refresh-State
}

function Set-PromptMode($mode) {
  $script:PromptMode = $mode
  if ($script:PromptModeLabel) { $script:PromptModeLabel.Text = "当前：$mode" }
  Refresh-State
}

function Show-Panel($kind) {
  if ($kind -eq "history") {
    $script:QuickTitle.Text = "历史记录"
    $script:QuickBody.Text = "真实目录：$AppDir\history`r`n提示词备份：history\prompt_files`r`n生成后会自动追加记录。"
    Add-Log "已切换到历史面板。"
  }
  if ($kind -eq "outputs") {
    $script:QuickTitle.Text = "输出图库"
    $script:QuickBody.Text = "真实目录：$AppDir\outputs`r`n文生图：outputs\日期\text-to-image`r`n图生图：outputs\日期\image-to-image"
    Add-Log "已切换到输出面板。"
  }
  if ($kind -eq "key") {
    $script:QuickTitle.Text = "API Key 设置"
    $script:QuickBody.Text = "保存位置：config\api_key.txt`r`n输入后点击保存 Key。"
    $script:ApiInput.Focus()
    Add-Log "请填写或更新 API Key。"
  }
}

function Refresh-ReferenceList {
  if (-not $script:RefList -or -not $script:ThumbImages) { return }
  $script:RefList.BeginUpdate()
  $script:RefList.Items.Clear()
  $script:ThumbImages.Images.Clear()

  for ($i = 0; $i -lt $script:ReferenceFiles.Count; $i++) {
    $file = $script:ReferenceFiles[$i]
    if (-not (Test-Path -LiteralPath $file)) { continue }
    try {
      $img = [System.Drawing.Image]::FromFile($file)
      $thumb = New-Object System.Drawing.Bitmap(72, 72)
      $gfx = [System.Drawing.Graphics]::FromImage($thumb)
      $gfx.Clear($Panel2)
      $gfx.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
      $gfx.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
      $ratio = [Math]::Min(72 / $img.Width, 72 / $img.Height)
      $w = [int]($img.Width * $ratio)
      $h = [int]($img.Height * $ratio)
      $x = [int]((72 - $w) / 2)
      $y = [int]((72 - $h) / 2)
      $gfx.DrawImage($img, $x, $y, $w, $h)
      $gfx.Dispose()
      $img.Dispose()
      $script:ThumbImages.Images.Add($thumb)
      $item = New-Object System.Windows.Forms.ListViewItem("图 $($i + 1)")
      $item.ImageIndex = $script:ThumbImages.Images.Count - 1
      $item.Tag = $file
      $item.ToolTipText = $file
      $script:RefList.Items.Add($item) | Out-Null
    } catch {
      $item = New-Object System.Windows.Forms.ListViewItem("图 $($i + 1)")
      $item.Tag = $file
      $item.ToolTipText = $file
      $script:RefList.Items.Add($item) | Out-Null
    }
  }
  $script:RefList.EndUpdate()
}

function Add-ReferenceFile($file) {
  if (-not (Test-Path -LiteralPath $file)) { return }
  $ext = [System.IO.Path]::GetExtension($file).ToLowerInvariant()
  if ($ext -notin @(".png", ".jpg", ".jpeg", ".webp")) { return }
  if (-not $script:ReferenceFiles.Contains($file)) {
    $script:ReferenceFiles.Add($file)
  }
  Refresh-ReferenceList
  Set-Mode "i2i"
}

function Get-SelectedReferenceIndex {
  if (-not $script:RefList -or $script:RefList.SelectedItems.Count -eq 0) { return -1 }
  return $script:RefList.SelectedItems[0].Index
}

function View-SelectedReference {
  $index = Get-SelectedReferenceIndex
  if ($index -lt 0 -or $index -ge $script:ReferenceFiles.Count) { return }
  $file = $script:ReferenceFiles[$index]
  if (Test-Path -LiteralPath $file) { Invoke-Item -LiteralPath $file }
}

function Remove-SelectedReference {
  $index = Get-SelectedReferenceIndex
  if ($index -lt 0 -or $index -ge $script:ReferenceFiles.Count) { return }
  $script:ReferenceFiles.RemoveAt($index)
  Refresh-ReferenceList
  if ($index -lt $script:RefList.Items.Count) { $script:RefList.Items[$index].Selected = $true }
}

function Move-SelectedReference($direction) {
  $index = Get-SelectedReferenceIndex
  if ($index -lt 0) { return }
  $target = $index + $direction
  if ($target -lt 0 -or $target -ge $script:ReferenceFiles.Count) { return }
  $tmp = $script:ReferenceFiles[$index]
  $script:ReferenceFiles[$index] = $script:ReferenceFiles[$target]
  $script:ReferenceFiles[$target] = $tmp
  Refresh-ReferenceList
  $script:RefList.Items[$target].Selected = $true
  $script:RefList.Items[$target].EnsureVisible()
}

function Paste-ReferenceFromClipboard {
  try {
    if ([System.Windows.Forms.Clipboard]::ContainsFileDropList()) {
      $files = [System.Windows.Forms.Clipboard]::GetFileDropList()
      foreach ($file in $files) { Add-ReferenceFile $file }
      Add-Log "已从剪贴板添加参考图文件。"
      return
    }
    if ([System.Windows.Forms.Clipboard]::ContainsImage()) {
      Ensure-AppFolders
      $img = [System.Windows.Forms.Clipboard]::GetImage()
      $name = "pasted_reference_" + (Get-Date -Format "yyyyMMdd_HHmmss_fff") + ".png"
      $file = Join-Path (Join-Path $AppDir "temp") $name
      $img.Save($file, [System.Drawing.Imaging.ImageFormat]::Png)
      Add-ReferenceFile $file
      Add-Log "已从剪贴板粘贴参考图。"
      return
    }
    Add-Log "剪贴板里没有可用的图片或图片文件。"
  } catch {
    Add-Log ("粘贴参考图失败：" + $_.Exception.Message)
  }
}

function Save-CurrentInputs {
  Ensure-AppFolders
  $apiKey = $script:ApiInput.Text.Trim()
  $prompt = $script:PromptBox.Text.Trim()
  if (-not $apiKey) {
    [System.Windows.Forms.MessageBox]::Show("请先填写 API Key。", "缺少 API Key") | Out-Null
    return $false
  }
  if (-not $prompt) {
    [System.Windows.Forms.MessageBox]::Show("提示词不能为空。", "缺少提示词") | Out-Null
    return $false
  }
  Set-Content -LiteralPath (Join-Path $AppDir "config\api_key.txt") -Value $apiKey -Encoding UTF8
  Set-Content -LiteralPath (Join-Path $AppDir "temp\current_prompt.txt") -Value $prompt -Encoding UTF8
  $refsPath = Join-Path $AppDir "temp\session_references.txt"
  if ($script:Mode -eq "i2i" -and $script:ReferenceFiles.Count -gt 0) {
    Set-Content -LiteralPath $refsPath -Value $script:ReferenceFiles -Encoding UTF8
  } elseif (Test-Path -LiteralPath $refsPath) {
    Remove-Item -LiteralPath $refsPath -Force
  }
  return $true
}

function Find-LatestOutput {
  $outDir = Join-Path $AppDir "outputs"
  if (-not (Test-Path -LiteralPath $outDir)) { return "" }
  $latest = Get-ChildItem -LiteralPath $outDir -Recurse -File -Include *.png,*.jpg,*.jpeg,*.webp -ErrorAction SilentlyContinue |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1
  if ($latest) { return $latest.FullName }
  return ""
}

function Find-LatestOutputAfter($startTime) {
  $outDir = Join-Path $AppDir "outputs"
  if (-not (Test-Path -LiteralPath $outDir)) { return "" }
  $latest = Get-ChildItem -LiteralPath $outDir -Recurse -File -Include *.png,*.jpg,*.jpeg,*.webp -ErrorAction SilentlyContinue |
    Where-Object { $_.LastWriteTime -ge $startTime } |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1
  if ($latest) { return $latest.FullName }
  return ""
}

function Get-OutputPathFromLog($stdoutPath) {
  if ([string]::IsNullOrWhiteSpace($stdoutPath)) { return "" }
  if (-not (Test-Path -LiteralPath $stdoutPath)) { return "" }
  $raw = Get-Content -LiteralPath $stdoutPath -Raw -Encoding UTF8
  $match = [regex]::Match($raw, "Image saved to:\s*\r?\n(?<path>.+?\.png)", [System.Text.RegularExpressions.RegexOptions]::Singleline)
  if ($match.Success) {
    $outputPath = $match.Groups["path"].Value.Trim()
    if (Test-Path -LiteralPath $outputPath) { return $outputPath }
  }
  return ""
}

function Show-OutputPreview($file) {
  if (-not $file -or -not (Test-Path -LiteralPath $file)) { return }
  try {
    if ($script:PreviewBox.Image) {
      $old = $script:PreviewBox.Image
      $script:PreviewBox.Image = $null
      $old.Dispose()
    }
    $bytes = [System.IO.File]::ReadAllBytes($file)
    $stream = New-Object System.IO.MemoryStream(,$bytes)
    $script:PreviewBox.Image = [System.Drawing.Image]::FromStream($stream)
    if ($script:QuickTitle) { $script:QuickTitle.Text = "输出图库" }
    if ($script:QuickBody) { $script:QuickBody.Text = "本次生成完成，图片路径如下。" }
    $script:PreviewBox.Visible = $true
    $script:OutputPath.Text = $file
    $script:LastOutputPath = $file
  } catch {
    Add-Log "图片预览失败：" + $_.Exception.Message
  }
}

function Start-Generate {
  try {
    if (-not (Save-CurrentInputs)) { return }
    $node = Get-Command node -ErrorAction SilentlyContinue
    if (-not $node) {
      [System.Windows.Forms.MessageBox]::Show("没有检测到 Node.js。", "无法生成") | Out-Null
      return
    }

    $script:GenerateButton.Enabled = $false
    if ($script:TopGenerate) { $script:TopGenerate.Enabled = $false }
    $script:Progress.Value = 8
    $script:ProgressText.Text = "运行中：整理参数"
    Add-Log "开始生成：$($script:RatioLabel) · $($script:ImageSize)"

    $logDir = Join-Path $AppDir "temp"
    if (-not (Test-Path -LiteralPath $logDir)) { New-Item -ItemType Directory -Path $logDir | Out-Null }
    $script:StdoutPath = Join-Path $logDir "launcher_stdout.log"
    $script:StderrPath = Join-Path $logDir "launcher_stderr.log"
    "" | Set-Content -LiteralPath $script:StdoutPath -Encoding UTF8
    "" | Set-Content -LiteralPath $script:StderrPath -Encoding UTF8

    $script:GenerationStartTime = Get-Date

    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $node.Source
    $psi.Arguments = "generate-image-unified-mode.js"
    $psi.WorkingDirectory = $AppDir
    $psi.UseShellExecute = $false
    $psi.RedirectStandardOutput = $false
    $psi.RedirectStandardError = $false
    $psi.CreateNoWindow = $true
    $psi.EnvironmentVariables["XAI_API_KEY"] = $script:ApiInput.Text.Trim()
    $psi.EnvironmentVariables["WORK_MODE"] = $script:Mode
    $psi.EnvironmentVariables["RATIO_LABEL"] = $script:RatioLabel
    $psi.EnvironmentVariables["IMAGE_SIZE"] = $script:ImageSize

    $cmdArgs = '/d /s /c ""' + $node.Source + '" generate-image-unified-mode.js > "' + $script:StdoutPath + '" 2> "' + $script:StderrPath + '""'
    $psi.FileName = "$env:ComSpec"
    $psi.Arguments = $cmdArgs

    $process = New-Object System.Diagnostics.Process
    $process.StartInfo = $psi
    $process.EnableRaisingEvents = $false
    $process.Start() | Out-Null
    $script:CurrentProcess = $process

    Stop-ProgressTimer

    $timer = New-Object System.Windows.Forms.Timer
    $timer.Interval = 600
    $timer.Add_Tick({
      try {
        if ($script:Progress.Value -lt 92) {
          $script:Progress.Value = [Math]::Min(92, $script:Progress.Value + 5)
          $script:ProgressText.Text = "运行中：等待模型返回 " + $script:Progress.Value + "%"
        }

        $exactOutput = Get-OutputPathFromLog $script:StdoutPath
        if ($exactOutput) {
          Stop-ProgressTimer
          if ($script:Progress) { $script:Progress.Value = 100 }
          if ($script:ProgressText) { $script:ProgressText.Text = "完成：已生成图片" }
          if ($script:GenerateButton) { $script:GenerateButton.Enabled = $true }
          if ($script:TopGenerate) { $script:TopGenerate.Enabled = $true }
          Show-OutputPreview $exactOutput
          Add-Log "本次生成图片：$exactOutput"
          if ($script:CurrentProcess -and -not $script:CurrentProcess.HasExited) {
            try { $script:CurrentProcess.Kill() } catch {}
          }
          return
        }

        $newOutput = Find-LatestOutputAfter $script:GenerationStartTime
        if ($newOutput) {
          $script:ProgressText.Text = "运行中：等待确认本次图片路径"
        }

        if ($script:CurrentProcess -and $script:CurrentProcess.HasExited) {
          Stop-ProgressTimer

          $outText = if ($script:StdoutPath -and (Test-Path -LiteralPath $script:StdoutPath)) { Get-Content -LiteralPath $script:StdoutPath -Raw -Encoding UTF8 } else { "" }
          $errText = if ($script:StderrPath -and (Test-Path -LiteralPath $script:StderrPath)) { Get-Content -LiteralPath $script:StderrPath -Raw -Encoding UTF8 } else { "" }
          if ($outText.Trim()) { Add-Log $outText.Trim() }
          if ($errText.Trim()) { Add-Log $errText.Trim() }

          $exitCode = $script:CurrentProcess.ExitCode
          if ($script:GenerateButton) { $script:GenerateButton.Enabled = $true }
          if ($script:TopGenerate) { $script:TopGenerate.Enabled = $true }

          if ($exitCode -eq 0) {
            if ($script:Progress) { $script:Progress.Value = 100 }
            if ($script:ProgressText) { $script:ProgressText.Text = "完成：正在加载最新图片" }
            Add-Log "任务完成。"
            $latest = Find-LatestOutput
            if ($latest) {
              Show-OutputPreview $latest
              Add-Log "最新图片：$latest"
            } else {
              Add-Log "生成结束，但没有在 outputs 中找到图片。"
            }
          } else {
            if ($script:ProgressText) { $script:ProgressText.Text = "生成失败" }
            Add-Log "生成进程退出码：$exitCode"
          }
        }
      } catch {
        Stop-ProgressTimer
        if ($script:GenerateButton) { $script:GenerateButton.Enabled = $true }
        if ($script:TopGenerate) { $script:TopGenerate.Enabled = $true }
        if ($script:ProgressText) { $script:ProgressText.Text = "生成失败" }
        Add-Log ("生成监控错误：" + $_.Exception.Message)
      }
    })
    $script:ProgressTimer = $timer
    $timer.Start()
  } catch {
    Stop-ProgressTimer
    if ($script:GenerateButton) { $script:GenerateButton.Enabled = $true }
    if ($script:TopGenerate) { $script:TopGenerate.Enabled = $true }
    if ($script:ProgressText) { $script:ProgressText.Text = "生成失败" }
    $message = $_.Exception.Message
    Add-Log ("生成启动错误：" + $message)
    [System.Windows.Forms.MessageBox]::Show($message, "生成启动错误") | Out-Null
  }
}

if (-not (Test-Path -LiteralPath $AppDir)) {
  [System.Windows.Forms.MessageBox]::Show("没有找到目录：$AppDir", "微辰启动器") | Out-Null
  exit
}
Ensure-AppFolders

$script:Form = New-Object System.Windows.Forms.Form
$Form.Text = "微辰启动器 - 参考图增强版"
$Form.Size = New-Object System.Drawing.Size(1500, 980)
$Form.MinimumSize = New-Object System.Drawing.Size(1320, 900)
$Form.StartPosition = "CenterScreen"
$Form.BackColor = $Bg
$Form.ForeColor = $Text
$Form.Font = New-Object System.Drawing.Font("Microsoft YaHei UI", 9)
$Form.ShowInTaskbar = $true
$Form.TopMost = $true
$Form.KeyPreview = $true
$Form.Add_KeyDown({
  if ($_.Control -and $_.KeyCode -eq [System.Windows.Forms.Keys]::V) {
    $focused = $script:Form.ActiveControl
    if ($focused -ne $script:PromptBox -and $focused -ne $script:ApiInput -and $focused -ne $script:CustomSize) {
      Paste-ReferenceFromClipboard
      $_.SuppressKeyPress = $true
    }
  }
})

$Form.Controls.Add((New-Label "微辰启动器" 28 22 260 36 20 $true))
$script:ModeStatus = New-Label "● 当前：文生图" 30 58 160 28 10 $true $Accent
$Form.Controls.Add($ModeStatus)

$script:TopStart = New-Button "启动生成" 785 24 100 42 $true
$TopHistory = New-Button "历史" 900 24 70 42
$TopOutputs = New-Button "输出" 981 24 70 42
$TopKey = New-Button "Key" 1062 24 70 42
$Form.Controls.AddRange(@($TopStart, $TopHistory, $TopOutputs, $TopKey))
$script:TopStart.Add_Click({ Start-Generate })
$TopHistory.Add_Click({ Show-Panel "history" })
$TopOutputs.Add_Click({ Show-Panel "outputs" })
$TopKey.Add_Click({ Show-Panel "key" })

$tileY = 104
$script:TileT2I = New-Button "文生图`r`n`r`n清空本轮参考图，只按提示词生成。" 28 $tileY 240 128
$script:TileI2I = New-Button "图生图`r`n`r`n拖入多张参考图并保持顺序。" 282 $tileY 240 128
$TileLong = New-Button "长提示词`r`n`r`n适合中文长文本，不再依赖 CMD 粘贴。" 536 $tileY 240 128
$TileApi = New-Button "API Key`r`n`r`n写入 config/api_key.txt。" 790 $tileY 240 128
$Form.Controls.AddRange(@($TileT2I, $TileI2I, $TileLong, $TileApi))
$TileT2I.Add_Click({ Set-Mode "t2i"; Add-Log "已切换到文生图。" })
$TileI2I.Add_Click({ Set-Mode "i2i"; Add-Log "已切换到图生图。" })
$TileLong.Add_Click({ Set-PromptMode "新增长提示词"; $script:PromptBox.Focus(); Add-Log "已切换到长提示词。" })
$TileApi.Add_Click({ Show-Panel "key" })

$PromptPanel = New-Panel 28 250 1002 232
$Form.Controls.Add($PromptPanel)
$PromptPanel.Controls.Add((New-Label "提示词" 14 12 120 26 11 $true))
$script:PromptCount = New-Label "0 字 · 1 行" 846 12 130 26 9 $false $Muted
$PromptPanel.Controls.Add($PromptCount)
$script:PromptBox = New-Object System.Windows.Forms.TextBox
$PromptBox.Multiline = $true
$PromptBox.ScrollBars = "Vertical"
$PromptBox.SetBounds(16, 44, 968, 168)
$PromptBox.BackColor = $Panel2
$PromptBox.ForeColor = $Text
$PromptBox.BorderStyle = "FixedSingle"
$PromptBox.Font = New-Object System.Drawing.Font("Microsoft YaHei UI", 10)
$PromptBox.Add_TextChanged({
  $chars = $script:PromptBox.Text.Length
  $lines = if ($script:PromptBox.Text.Length -eq 0) { 1 } else { ($script:PromptBox.Text -split "`r?`n").Count }
  $script:PromptCount.Text = "$chars 字 · $lines 行"
})
$PromptPanel.Controls.Add($PromptBox)

$SizePanel = New-Panel 28 502 1002 234
$Form.Controls.Add($SizePanel)
$SizePanel.Controls.Add((New-Label "尺寸选择" 14 12 160 26 11 $true))
$SizePanel.Controls.Add((New-Label "含全部 bat 预设" 836 12 140 26 9 $false $Muted))
$ratios = @(
  @("1:1","2880x2880"), @("2:3","2336x3504"), @("3:2","3504x2336"), @("3:4","2448x3264"), @("4:3","3264x2448"),
  @("9:16","2160x3840"), @("16:9","3840x2160"), @("4:5","2560x3200"), @("5:4","3200x2560"), @("2:1","3840x1920"),
  @("1:2","1920x3840"), @("3:5","2208x3680"), @("5:3","3680x2208"), @("2:5","1536x3840"), @("5:2","3840x1536")
)
$script:RatioButtons = @()
for ($i = 0; $i -lt $ratios.Count; $i++) {
  $col = $i % 5
  $row = [Math]::Floor($i / 5)
  $x = 16 + ($col * 194)
  $y = 46 + ($row * 62)
  $b = New-Button "$($ratios[$i][0])`r`n$($ratios[$i][1])" $x $y 184 52
  $b.Tag = @{ Label = $ratios[$i][0]; Size = $ratios[$i][1] }
  $b.Add_Click({
    $script:RatioLabel = $this.Tag.Label
    $script:ImageSize = $this.Tag.Size
    foreach ($rb in $script:RatioButtons) { Set-ButtonActive $rb $false }
    Set-ButtonActive $this $true
    Refresh-State
  })
  $script:RatioButtons += $b
  $SizePanel.Controls.Add($b)
}
Set-ButtonActive $script:RatioButtons[0] $true
$script:CustomSize = New-Object System.Windows.Forms.TextBox
$CustomSize.SetBounds(16, 178, 184, 32)
$CustomSize.BackColor = $Panel2
$CustomSize.ForeColor = $Text
$CustomSize.BorderStyle = "FixedSingle"
$SizePanel.Controls.Add($CustomSize)
$UseCustom = New-Button "使用自定义尺寸" 212 176 150 36
$UseCustom.Add_Click({
  $value = $script:CustomSize.Text.Trim()
  if ($value -notmatch '^\d+x\d+$') {
    [System.Windows.Forms.MessageBox]::Show("请输入类似 1200x1600 的尺寸。", "自定义尺寸") | Out-Null
    return
  }
  $script:RatioLabel = "custom"
  $script:ImageSize = $value
  foreach ($rb in $script:RatioButtons) { Set-ButtonActive $rb $false }
  Refresh-State
})
$SizePanel.Controls.Add($UseCustom)

$script:LogBox = New-Object System.Windows.Forms.TextBox
$LogBox.Multiline = $true
$LogBox.ScrollBars = "Vertical"
$LogBox.SetBounds(28, 752, 1002, 110)
$LogBox.BackColor = [System.Drawing.Color]::FromArgb(14, 15, 17)
$LogBox.ForeColor = $Muted
$LogBox.BorderStyle = "FixedSingle"
$LogBox.ReadOnly = $true
$Form.Controls.Add($LogBox)

$rightX = 1048
$rightW = 420
$script:QuickPanel = New-Panel $rightX 88 $rightW 220
$Form.Controls.Add($QuickPanel)
$script:QuickTitle = New-Label "输出图库" 14 8 160 22 10 $true
$script:QuickBody = New-Label "生成完成后会在这里显示本次图片。" 14 34 388 32 8 $false $Muted
$QuickPanel.Controls.AddRange(@($QuickTitle, $QuickBody))
$script:PreviewPanel = $QuickPanel
$script:PreviewBox = New-Object System.Windows.Forms.PictureBox
$PreviewBox.SetBounds(14, 70, 388, 112)
$PreviewBox.SizeMode = "Zoom"
$PreviewBox.BackColor = $Panel2
$PreviewBox.BorderStyle = "FixedSingle"
$QuickPanel.Controls.Add($PreviewBox)
$script:OutputPath = New-Label "" 14 188 388 22 8 $false $Muted
$QuickPanel.Controls.Add($OutputPath)

$ModePanel = New-Panel $rightX 322 $rightW 82
$Form.Controls.Add($ModePanel)
$ModePanel.Controls.Add((New-Label "模式" 10 8 80 22 10 $true))
$script:ModeT2I = New-Button "文生图" 14 36 188 34 $true
$script:ModeI2I = New-Button "图生图" 214 36 188 34
$ModePanel.Controls.AddRange(@($ModeT2I, $ModeI2I))
$ModeT2I.Add_Click({ Set-Mode "t2i" })
$ModeI2I.Add_Click({ Set-Mode "i2i" })

$PromptModePanel = New-Panel $rightX 418 $rightW 164
$Form.Controls.Add($PromptModePanel)
$PromptModePanel.Controls.Add((New-Label "提示词来源" 10 8 100 22 10 $true))
$script:PromptModeLabel = New-Label "当前：新增长提示词" 14 32 260 22 8 $false $Muted
$PromptModePanel.Controls.Add($PromptModeLabel)
$pmodes = @("复用上次", "短提示词", "编辑上次", "新增长提示词", "导入 TXT")
for ($i = 0; $i -lt $pmodes.Count; $i++) {
  $b = New-Button $pmodes[$i] 14 (48 + $i * 23) 388 21
  $modeValue = $pmodes[$i]
  $b.Add_Click({
    Set-PromptMode $this.Text
    if ($this.Text -eq "复用上次") {
      $lastPrompt = Join-Path $AppDir "config\last_prompt.txt"
      if (Test-Path -LiteralPath $lastPrompt) { $script:PromptBox.Text = Get-Content -LiteralPath $lastPrompt -Raw }
    }
    if ($this.Text -eq "编辑上次") {
      $lastPrompt = Join-Path $AppDir "config\last_prompt.txt"
      if (-not (Test-Path -LiteralPath $lastPrompt)) { "" | Set-Content -LiteralPath $lastPrompt -Encoding UTF8 }
      Start-Process notepad.exe $lastPrompt
    }
    if ($this.Text -eq "导入 TXT") {
      $dialog = New-Object System.Windows.Forms.OpenFileDialog
      $dialog.Filter = "Text files|*.txt|All files|*.*"
      if ($dialog.ShowDialog() -eq "OK") { $script:PromptBox.Text = Get-Content -LiteralPath $dialog.FileName -Raw }
    }
  })
  $PromptModePanel.Controls.Add($b)
}

$ApiPanel = New-Panel $rightX 806 $rightW 108
$Form.Controls.Add($ApiPanel)
$ApiPanel.Controls.Add((New-Label "API Key" 10 8 80 22 10 $true))
$script:ApiInput = New-Object System.Windows.Forms.TextBox
$ApiInput.SetBounds(14, 34, 388, 28)
$ApiInput.UseSystemPasswordChar = $true
$ApiInput.BackColor = $Panel2
$ApiInput.ForeColor = $Text
$ApiInput.BorderStyle = "FixedSingle"
$ApiPanel.Controls.Add($ApiInput)
$SaveKey = New-Button "保存 Key" 14 70 388 28
$SaveKey.Add_Click({
  Ensure-AppFolders
  if (-not $script:ApiInput.Text.Trim()) {
    Add-Log "API Key 不能为空。"
    return
  }
  Set-Content -LiteralPath (Join-Path $AppDir "config\api_key.txt") -Value $script:ApiInput.Text.Trim() -Encoding UTF8
  Add-Log "API Key 已保存。"
})
$ApiPanel.Controls.Add($SaveKey)
$keyFile = Join-Path $AppDir "config\api_key.txt"
if (Test-Path -LiteralPath $keyFile) { $ApiInput.Text = (Get-Content -LiteralPath $keyFile -Raw).Trim() }

$RefPanel = New-Panel $rightX 596 $rightW 196
$Form.Controls.Add($RefPanel)
$RefPanel.Controls.Add((New-Label "参考图管理" 10 8 120 22 11 $true $Accent))
$RefPanel.Controls.Add((New-Label "增强版：拖入 / Ctrl+V 粘贴 / 双击查看 / 删除排序" 14 32 360 18 8 $false $Muted))
$AddRef = New-Button "添加参考图" 290 8 112 24
$RefPanel.Controls.Add($AddRef)
$script:ThumbImages = New-Object System.Windows.Forms.ImageList
$ThumbImages.ImageSize = New-Object System.Drawing.Size(72, 72)
$script:RefList = New-Object System.Windows.Forms.ListView
$RefList.SetBounds(14, 58, 388, 98)
$RefList.BackColor = $Panel2
$RefList.ForeColor = $Text
$RefList.BorderStyle = "FixedSingle"
$RefList.View = "LargeIcon"
$RefList.LargeImageList = $ThumbImages
$RefList.AllowDrop = $true
$RefList.MultiSelect = $false
$RefList.HideSelection = $false
$RefPanel.Controls.Add($RefList)
$ViewRef = New-Button "查看" 14 162 74 26
$DeleteRef = New-Button "删除" 94 162 74 26
$MoveRefUp = New-Button "上移" 254 162 70 26
$MoveRefDown = New-Button "下移" 332 162 70 26
$RefPanel.Controls.AddRange(@($ViewRef, $DeleteRef, $MoveRefUp, $MoveRefDown))
$AddRef.Add_Click({
  $dialog = New-Object System.Windows.Forms.OpenFileDialog
  $dialog.Filter = "Image files|*.png;*.jpg;*.jpeg;*.webp"
  $dialog.Multiselect = $true
  if ($dialog.ShowDialog() -eq "OK") { foreach ($file in $dialog.FileNames) { Add-ReferenceFile $file } }
})
$ViewRef.Add_Click({ View-SelectedReference })
$DeleteRef.Add_Click({ Remove-SelectedReference })
$MoveRefUp.Add_Click({ Move-SelectedReference -1 })
$MoveRefDown.Add_Click({ Move-SelectedReference 1 })
$RefList.Add_DoubleClick({ View-SelectedReference })
$RefList.Add_KeyDown({
  if ($_.Control -and $_.KeyCode -eq [System.Windows.Forms.Keys]::V) {
    Paste-ReferenceFromClipboard
    $_.SuppressKeyPress = $true
  } elseif ($_.KeyCode -eq [System.Windows.Forms.Keys]::Delete) {
    Remove-SelectedReference
    $_.SuppressKeyPress = $true
  }
})
$RefList.Add_DragEnter({
  if ($_.Data.GetDataPresent([Windows.Forms.DataFormats]::FileDrop)) { $_.Effect = [Windows.Forms.DragDropEffects]::Copy }
})
$RefList.Add_DragDrop({
  $files = $_.Data.GetData([Windows.Forms.DataFormats]::FileDrop)
  foreach ($file in $files) { Add-ReferenceFile $file }
})

$ProgressPanel = New-Panel $rightX 928 $rightW 50
$Form.Controls.Add($ProgressPanel)
$script:ProgressText = New-Label "待开始" 14 4 388 18 8 $false $Muted
$script:Progress = New-Object System.Windows.Forms.ProgressBar
$Progress.SetBounds(14, 26, 388, 14)
$Progress.Minimum = 0
$Progress.Maximum = 100
$Progress.Value = 0
$ProgressPanel.Controls.AddRange(@($ProgressText, $Progress))

$OpenHistoryAction = { Start-Process (Join-Path $AppDir "history") }
$OpenOutputsAction = { Start-Process (Join-Path $AppDir "outputs") }
$TopHistory.Add_DoubleClick($OpenHistoryAction)
$TopOutputs.Add_DoubleClick($OpenOutputsAction)

$script:GenerateButton = $TopStart
Refresh-State
Add-Log "启动器已就绪。"
$bringFrontTimer = New-Object System.Windows.Forms.Timer
$bringFrontTimer.Interval = 1200
$bringFrontTimer.Add_Tick({
  $bringFrontTimer.Stop()
  $script:Form.TopMost = $false
  $script:Form.Activate()
})
$bringFrontTimer.Start()
[void]$Form.ShowDialog()











