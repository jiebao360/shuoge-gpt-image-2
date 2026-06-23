import fs from 'node:fs';
import path from 'node:path';

const PRESETS_FILE = path.join('config', 'project_presets.json');
const PRESET_TEMPLATE_DIR = path.join('config', 'project_presets');
const LAST_OUTPUT_FILE = path.join('config', 'last_output_image.txt');

const OPTIONAL_IMAGE3_INPUT = '- Image 3: previous-pass render for atmosphere, finish quality, spacing rhythm, and premium direction only.';
const OPTIONAL_IMAGE3_USAGE = '- If Image 3 is provided, use it only as refinement direction. Do not let it override the exact product identity from Image 1 or the required information from Image 2.';

const DEFAULT_PROMPT_TEMPLATE = `Create a premium mobile e-commerce long poster for a Chinese baijiu gift box brand named 御膳礼宾.

Use case: product-mockup
Asset type: luxury mobile e-commerce long poster

Input images:
- Image 1: exact bottle, exact yellow gift box, exact dragon label, and exact packaging identity.
- Image 2: supporting information boards and detail references that should still be represented in the poster.
{{OPTIONAL_IMAGE3_INPUT}}

Primary objective:
Create or refine a top-tier baijiu detail poster that feels premium, spacious, calm, and retail-ready for Chinese mobile shopping.

Critical requirements:
- Preserve the exact product identity from Image 1.
- Keep the poster vertical 1:3 for mobile.
- Build stronger hierarchy and more breathing room between sections.
- Reduce clutter, especially in the lower half.
- All titles, captions, labels, and chips must stay fully inside safe margins.
- Never place text on top of the bottle, gift box, or major product silhouette.
- No text touching borders, no text colliding with product edges, no cramped text blocks.
- Use fewer words, larger spacing, and cleaner text grouping.

Layout direction:
- Large premium hero section at the top with bottle and gift box.
- One elegant feature/value block.
- One clean product-intro block.
- One restrained culture or craft block.
- A compact bottom strip only if it still looks spacious; otherwise omit it.

Typography direction:
- Minimal Chinese product-facing copy only.
- Titles should feel premium, quiet, and controlled.
- Keep every text block clearly separated from product imagery.

Visual direction:
- Deep lacquer brown, warm gold, ivory, subtle palace red.
- Tasteful light shaping, richer material realism, and more deliberate symmetry.

Avoid:
- crowded collage look
- cheap template feeling
- text overlaying product imagery
- overfilled bottom area
- overlapping titles and images

{{OPTIONAL_IMAGE3_USAGE}}`;

const DEFAULT_PRESET_STORE = {
  version: 1,
  presets: [
    {
      id: 'yushan-libin',
      name: '御膳礼宾',
      description: '白酒详情长图工作流：1:3、默认长提示词、先 key_refs 再 info_refs，可选带上上一版成图继续细化。',
      mode: 'i2i',
      ratioLabel: '1:3',
      imageSize: '1536x4608',
      promptTemplateFile: path.join('config', 'project_presets', 'yushan-libin.prompt.txt'),
      defaultIncludeLastOutput: true,
      baseReferences: [
        { name: 'key_refs.png', path: path.join('temp', 'gpt2_refs', 'key_refs.png') },
        { name: 'info_refs.png', path: path.join('temp', 'gpt2_refs', 'info_refs.png') },
      ],
    },
  ],
};

function normalizeRelative(relPath) {
  return String(relPath || '').replaceAll('\\', '/');
}

function ensureDir(targetPath) {
  fs.mkdirSync(targetPath, { recursive: true });
}

export function getProjectPresetsFilePath(appDir) {
  return path.join(appDir, PRESETS_FILE);
}

export function getLastOutputFilePath(appDir) {
  return path.join(appDir, LAST_OUTPUT_FILE);
}

function getDefaultPromptTemplatePath(appDir) {
  return path.join(appDir, PRESET_TEMPLATE_DIR, 'yushan-libin.prompt.txt');
}

export function ensureProjectPresetFiles(appDir) {
  ensureDir(path.join(appDir, 'config'));
  ensureDir(path.join(appDir, PRESET_TEMPLATE_DIR));

  const presetsFile = getProjectPresetsFilePath(appDir);
  if (!fs.existsSync(presetsFile)) {
    fs.writeFileSync(presetsFile, JSON.stringify(DEFAULT_PRESET_STORE, null, 2), 'utf8');
  }

  const promptTemplatePath = getDefaultPromptTemplatePath(appDir);
  if (!fs.existsSync(promptTemplatePath)) {
    fs.writeFileSync(promptTemplatePath, DEFAULT_PROMPT_TEMPLATE, 'utf8');
  }
}

export function readProjectPresetStore(appDir) {
  ensureProjectPresetFiles(appDir);
  const raw = fs.readFileSync(getProjectPresetsFilePath(appDir), 'utf8');
  const parsed = JSON.parse(raw);
  if (!parsed || !Array.isArray(parsed.presets)) {
    throw new Error('项目预设文件格式无效。');
  }
  return parsed;
}

export function getPresetById(store, presetId) {
  const preset = store.presets.find((item) => item.id === presetId);
  if (!preset) {
    throw new Error(`未找到项目预设：${presetId}`);
  }
  return preset;
}

export function composePresetPrompt(template, { includeLastOutput = false } = {}) {
  return String(template || '')
    .replaceAll('{{OPTIONAL_IMAGE3_INPUT}}', includeLastOutput ? OPTIONAL_IMAGE3_INPUT : '')
    .replaceAll('{{OPTIONAL_IMAGE3_USAGE}}', includeLastOutput ? OPTIONAL_IMAGE3_USAGE : '')
    .trim();
}

function readPromptTemplate(appDir, preset) {
  const relPath = String(preset.promptTemplateFile || '').trim();
  const filePath = path.resolve(appDir, relPath || path.join(PRESET_TEMPLATE_DIR, `${preset.id}.prompt.txt`));

  if (fs.existsSync(filePath)) {
    return fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
  }

  return DEFAULT_PROMPT_TEMPLATE;
}

function toRelativeAppPath(appDir, fullPath) {
  return normalizeRelative(path.relative(appDir, fullPath));
}

export function readLastOutputPath(appDir) {
  try {
    const raw = fs.readFileSync(getLastOutputFilePath(appDir), 'utf8').replace(/^\uFEFF/, '').trim();
    if (!raw) return '';
    if (!fs.existsSync(raw)) return '';
    return raw;
  } catch {
    return '';
  }
}

export function writeLastOutputPath(appDir, outputPath) {
  ensureDir(path.join(appDir, 'config'));
  fs.writeFileSync(getLastOutputFilePath(appDir), String(outputPath || '').trim(), 'utf8');
}

export function resolvePresetReferences(appDir, preset, { includeLastOutput = false, lastOutputPath = '' } = {}) {
  const warnings = [];
  const refs = [];

  for (const ref of preset.baseReferences || []) {
    const fullPath = path.resolve(appDir, String(ref.path || ''));
    if (!fs.existsSync(fullPath)) {
      warnings.push(`预设参考图缺失：${ref.name || path.basename(fullPath)}`);
      continue;
    }
    refs.push({
      name: ref.name || path.basename(fullPath),
      fullPath,
      relativePath: toRelativeAppPath(appDir, fullPath),
      source: 'preset',
    });
  }

  if (includeLastOutput) {
    const resolvedLastOutput = String(lastOutputPath || '').trim() || readLastOutputPath(appDir);
    if (resolvedLastOutput && fs.existsSync(resolvedLastOutput)) {
      refs.push({
        name: path.basename(resolvedLastOutput),
        fullPath: resolvedLastOutput,
        relativePath: toRelativeAppPath(appDir, resolvedLastOutput),
        source: 'last-output',
      });
    } else {
      warnings.push('未找到上一版成图，本次只载入前两张参考图。');
    }
  }

  return { refs, warnings };
}

export function getPresetSummaries(appDir) {
  const store = readProjectPresetStore(appDir);
  return store.presets.map((preset) => ({
    id: preset.id,
    name: preset.name,
    description: preset.description || '',
    mode: preset.mode || 'i2i',
    ratioLabel: preset.ratioLabel || '1:1',
    imageSize: preset.imageSize || '1024x1024',
    defaultIncludeLastOutput: Boolean(preset.defaultIncludeLastOutput),
  }));
}

export function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  return null;
}

export function filePathToDataUrl(filePath) {
  const mimeType = getMimeType(filePath);
  if (!mimeType) {
    throw new Error(`不支持的图片格式：${path.basename(filePath)}`);
  }
  const base64 = fs.readFileSync(filePath).toString('base64');
  return `data:${mimeType};base64,${base64}`;
}

export function materializePreset(appDir, presetId, { includeLastOutput = false, lastOutputPath = '' } = {}) {
  const store = readProjectPresetStore(appDir);
  const preset = getPresetById(store, presetId);
  const promptTemplate = readPromptTemplate(appDir, preset);
  const { refs, warnings } = resolvePresetReferences(appDir, preset, {
    includeLastOutput,
    lastOutputPath,
  });

  return {
    presetId: preset.id,
    presetName: preset.name,
    description: preset.description || '',
    mode: preset.mode || 'i2i',
    ratioLabel: preset.ratioLabel || '1:1',
    imageSize: preset.imageSize || '1024x1024',
    prompt: composePresetPrompt(promptTemplate, {
      includeLastOutput: includeLastOutput && refs.some((item) => item.source === 'last-output'),
    }),
    references: refs,
    warnings,
  };
}
