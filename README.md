# 硕哥 GPT-Image-2 出图工具

> 基于 AinaibaHub GPT-Image-2 接口的本地出图工作流，支持文生图 / 图生图，内置 Web GUI 面板、命令行脚本与跨平台启动器。

## 功能特性

- 🎨 **文生图 + 图生图**：纯文本出图，或带参考图改图（保留产品身份）
- 🖥️ **Web GUI 面板**：可视化操作，比例预设、参考图拖拽、实时日志、出图预览
- 📐 **16 种比例预设 + 自定义尺寸**：1:1 / 2:3 / 9:16 / 16:9 / 1:3 长图等
- 📝 **长提示词管理**：编辑 / 复用上次 / 导入 TXT / 自动归档历史
- 🗂️ **项目预设**：一键恢复完整出图现场（如白酒详情长图 1:3）
- 🍎 **跨平台启动器**：macOS `.command` + Windows `.bat`
- 🔒 **最小像素预算保护**：自动放大过小尺寸，避免 API 报错

## 快速开始

```bash
# 1. 安装依赖环境：Node.js 18+
# 2. 配置 API Key（写入 config/api_key.txt，sk- 开头）
# 3. 启动 Web 面板
npm run web        # 打开 http://127.0.0.1:3210
```

命令行直出：

```bash
export XAI_API_KEY="sk-xxxx"
export WORK_MODE="t2i"
export IMAGE_SIZE="1024x1024"
export RATIO_LABEL="1:1"
# 提示词写入 temp/current_prompt.txt
node generate-image-unified-mode.js
```

详见 [SKILL.md](./SKILL.md)。

## 输出

- 图片：`outputs/日期/模式/比例/`
- 提示词副本：`history/prompt_files/日期/`
- 出图历史：`history/日期_prompts.txt`

## 测试

```bash
npm test    # node --test
```

## 许可证

MIT
