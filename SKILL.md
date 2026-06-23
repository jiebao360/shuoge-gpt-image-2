---
name: shuoge-gpt-image-2
description: 硕哥 GPT-Image-2 出图工具。基于 AinaibaHub GPT-Image-2 接口的文生图 / 图生图工作流，提供 Web GUI 面板、命令行脚本、Windows/macOS 启动器、长提示词管理与项目预设（如白酒详情长图 1:3）。当用户需要本地批量出图、电商详情长图、参考图改图、保存提示词历史时使用。
license: MIT
---

# 硕哥 GPT-Image-2 出图工具

基于 AinaibaHub GPT-Image-2 接口的本地出图工作流。支持**文生图（t2i）**与**图生图（i2i）**，
内置 Web GUI 控制面板、命令行核心脚本、Windows / macOS 双平台启动器、长提示词管理、
出图历史归档与项目预设（白酒详情长图等）。

## 何时使用

- 需要在本地用 GPT-Image-2 批量出图
- 电商详情长图 / 海报（如 1:3 竖版长图）
- 拿参考图改图（图生图，保留产品身份）
- 需要写、复用、归档长提示词（中文长 prompt 不适合直接粘进终端）
- 想要一个可视化的出图面板，而不是反复敲命令

## 准备工作

1. 安装 Node.js 18+
2. 准备 AinaibaHub API Key（以 `sk-` 开头）
3. 配置 Key：把 Key 写入 `config/api_key.txt`，或运行时按提示粘贴

> ⚠️ `config/api_key.txt` 不会随仓库发布，首次使用需自行填写。

## 三种使用方式

### 1. Web GUI 面板（推荐）

```bash
npm run web
# 或
node ./00_launcher/web_gui_server.mjs
```

浏览器打开 `http://127.0.0.1:3210`，面板支持：
- 文生图 / 图生图切换
- 16 种比例预设 + 自定义尺寸
- 长提示词编辑、复用上次、导入 TXT
- 参考图拖拽 / 粘贴 / 排序 / 删除
- 项目预设一键恢复（如白酒详情图现场）
- 实时日志 + 输出图预览

环境变量 `WEB_GUI_PORT` 可改端口（默认 3210）。

### 2. 命令行核心脚本

核心出图逻辑在 `generate-image-unified-mode.js`，通过环境变量驱动：

```bash
export XAI_API_KEY="sk-xxxx"        # API Key
export WORK_MODE="t2i"              # t2i 文生图 / i2i 图生图
export IMAGE_SIZE="1024x1024"       # 像素尺寸（低于 100 万像素会自动放大）
export RATIO_LABEL="1:1"            # 比例标签（仅用于记录与构图提示）

# 提示词写入 temp/current_prompt.txt
# 图生图时参考图路径写入 temp/session_references.txt（每行一个）
node generate-image-unified-mode.js
```

输出保存到 `outputs/日期/模式/比例/`，提示词副本归档到 `history/prompt_files/`。

### 3. macOS / Windows 启动器

- macOS：`npm run mac` 或双击 `00_launcher/启动器_web.command`
- Windows：双击 `00_launcher/启动器.bat` / `启动器_web.bat`

首次在 macOS 被拦截时：
```bash
chmod +x 00_launcher/*.command 01_tools/*.command 01_tools/run_gpt-image-2_v2_2_mac.sh
```

## 项目预设

`config/project_presets.json` 定义可复用工作流。内置示例 `御膳礼宾`（白酒详情长图）：
- 模式 i2i、比例 1:3、尺寸 1536x4608
- 先放 key_refs（产品主图）再放 info_refs（信息板）
- 可选带上一版成图作为第 3 张参考图继续细化

新增预设：在 `presets` 数组追加一项，提供 `id / name / mode / ratioLabel / imageSize /
promptTemplateFile / baseReferences`，prompt 模板放在 `config/project_presets/` 下。

## 目录结构

```
generate-image-unified-mode.js   # 核心出图脚本（fetch GPT-Image-2）
00_launcher/                     # 启动器 + Web GUI（server + web/）
01_tools/                        # 辅助脚本（打开目录、重置 Key、mac 运行脚本）
02_docs/                         # 使用说明
config/                          # 预设 + （运行后生成）api_key.txt / last_prompt.txt
test/                            # 预设逻辑单测（node --test）
```

运行后会自动生成 `outputs/`、`history/`、`temp/` 等目录。

## 关键约定

- **最小像素预算**：尺寸低于 1,048,576 像素会自动等比放大到该预算，避免 API 报错。
- **长提示词**：用 Web GUI 编辑或 TXT 导入，不要直接粘进终端（中文易截断）。
- **图生图参考图顺序**：第 1 张拖入的是 Image 1，依次类推；prompt 里需明确每张图的角色。
- **不内嵌密钥**：API Key 只存在本地 `config/api_key.txt`（chmod 600），发布时已排除。

## 测试

```bash
npm test        # node --test，校验项目预设加载逻辑
```
