import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import {
  ensureProjectPresetFiles,
  filePathToDataUrl,
  getPresetSummaries,
  materializePreset,
  readLastOutputPath,
  writeLastOutputPath,
} from './project_presets.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const APP_DIR = path.resolve(__dirname, '..');
const WEB_DIR = path.join(__dirname, 'web');
const DEFAULT_PORT = Number(process.env.WEB_GUI_PORT || 3210);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8',
};

const RATIO_PRESETS = [
  ['1:1', '2880x2880'], ['2:3', '2336x3504'], ['3:2', '3504x2336'], ['3:4', '2448x3264'], ['4:3', '3264x2448'],
  ['9:16', '2160x3840'], ['16:9', '3840x2160'], ['4:5', '2560x3200'], ['5:4', '3200x2560'], ['2:1', '3840x1920'],
  ['1:2', '1920x3840'], ['3:5', '2208x3680'], ['5:3', '3680x2208'], ['2:5', '1536x3840'], ['5:2', '3840x1536'],
  ['1:3', '1536x4608'],
];

function validateApiKey(raw) {
  const apiKey = String(raw || '').trim();
  if (!apiKey) return 'API Key 不能为空。';
  if (apiKey === 'test_key') return '当前是测试 Key（test_key），请替换为真实 API Key。';
  if (apiKey.includes('YOUR_KEY') || apiKey.includes('*')) return '检测到占位符/掩码 Key，请粘贴完整真实 Key。';
  if (/\s/.test(apiKey)) return 'API Key 不能包含空格或换行。';
  if (!apiKey.startsWith('sk-')) return 'API Key 格式异常：应以 sk- 开头。';
  if (apiKey.length < 24) return 'API Key 长度异常，请确认粘贴的是完整 Key。';
  return '';
}

function json(res, code, data) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function text(res, code, body) {
  res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(body);
}

async function ensureFolders() {
  const names = ['config', 'history', 'outputs', 'temp', 'prompt_files'];
  await Promise.all(names.map((name) => fsp.mkdir(path.join(APP_DIR, name), { recursive: true })));
  ensureProjectPresetFiles(APP_DIR);
}

async function readIfExists(filePath) {
  try {
    const raw = await fsp.readFile(filePath, 'utf8');
    return raw.replace(/^\uFEFF/, '').trim();
  } catch {
    return '';
  }
}

function sanitizeName(name) {
  return String(name || 'reference')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 80);
}

function getExtFromMime(mimeType) {
  if (mimeType === 'image/png') return '.png';
  if (mimeType === 'image/jpeg') return '.jpg';
  if (mimeType === 'image/webp') return '.webp';
  return '';
}

function getTimeTag() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

function isInsideApp(targetPath) {
  const relative = path.relative(APP_DIR, targetPath);
  return relative && !relative.startsWith('..') && !path.isAbsolute(relative);
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw);
}

function latestOutputAfter(startTime) {
  const outputDir = path.join(APP_DIR, 'outputs');
  let latest = null;

  function walk(dir) {
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
        continue;
      }
      const ext = path.extname(entry.name).toLowerCase();
      if (!['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) continue;
      const stat = fs.statSync(fullPath);
      if (stat.mtimeMs < startTime) continue;
      if (!latest || stat.mtimeMs > latest.mtimeMs) {
        latest = { path: fullPath, mtimeMs: stat.mtimeMs };
      }
    }
  }

  walk(outputDir);
  return latest ? latest.path : '';
}

function parseOutputPath(logText) {
  const regexes = [
    /Image saved to:\s*\r?\n(.+?\.(?:png|jpg|jpeg|webp))/i,
    /Output:\s*(.+?\.(?:png|jpg|jpeg|webp))/i,
  ];
  for (const regex of regexes) {
    const match = logText.match(regex);
    if (match && match[1]) {
      const candidate = match[1].trim();
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return '';
}

async function saveReferences(referenceImages) {
  const refs = Array.isArray(referenceImages) ? referenceImages : [];
  if (!refs.length) return [];

  const folder = path.join(APP_DIR, 'temp', 'web_refs', getTimeTag());
  await fsp.mkdir(folder, { recursive: true });

  const saved = [];
  for (let i = 0; i < refs.length; i += 1) {
    const ref = refs[i] || {};
    const dataUrl = String(ref.dataUrl || '');
    const match = dataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/i);
    if (!match) continue;

    const mimeType = match[1].toLowerCase();
    const ext = getExtFromMime(mimeType);
    if (!ext) continue;

    const base = sanitizeName(ref.name || `reference_${i + 1}`);
    const fileName = `${String(i + 1).padStart(2, '0')}_${base}${ext}`;
    const filePath = path.join(folder, fileName);
    const buffer = Buffer.from(match[2], 'base64');
    await fsp.writeFile(filePath, buffer);
    saved.push(filePath);
  }

  return saved;
}

function openBrowser(url) {
  const platform = process.platform;
  if (platform === 'darwin') {
    spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    return;
  }
  if (platform === 'win32') {
    spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
    return;
  }
  spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
}

function openPathInOS(targetPath) {
  const platform = process.platform;
  if (platform === 'darwin') {
    spawn('open', [targetPath], { detached: true, stdio: 'ignore' }).unref();
    return;
  }
  if (platform === 'win32') {
    spawn('cmd', ['/c', 'start', '', targetPath], { detached: true, stdio: 'ignore' }).unref();
    return;
  }
  spawn('xdg-open', [targetPath], { detached: true, stdio: 'ignore' }).unref();
}

async function handleApiState(res) {
  await ensureFolders();
  const apiKey = await readIfExists(path.join(APP_DIR, 'config', 'api_key.txt'));
  const lastPrompt = await readIfExists(path.join(APP_DIR, 'config', 'last_prompt.txt'));
  const lastOutputPath = readLastOutputPath(APP_DIR);
  json(res, 200, {
    ok: true,
    data: {
      apiKey,
      lastPrompt,
      lastOutputPath,
      ratioPresets: RATIO_PRESETS.map(([label, size]) => ({ label, size })),
      projectPresets: getPresetSummaries(APP_DIR),
    },
  });
}

async function handleApiApplyPreset(req, res) {
  const body = await readJsonBody(req);
  const presetId = String(body.presetId || '').trim();
  const includeLastOutput = Boolean(body.includeLastOutput);

  if (!presetId) {
    json(res, 400, { ok: false, message: '预设 ID 不能为空。' });
    return;
  }

  await ensureFolders();

  const preset = materializePreset(APP_DIR, presetId, {
    includeLastOutput,
    lastOutputPath: readLastOutputPath(APP_DIR),
  });

  const referenceImages = preset.references.map((item) => ({
    name: item.name,
    relativePath: item.relativePath,
    dataUrl: filePathToDataUrl(item.fullPath),
  }));

  json(res, 200, {
    ok: true,
    data: {
      presetId: preset.presetId,
      presetName: preset.presetName,
      description: preset.description,
      mode: preset.mode,
      ratioLabel: preset.ratioLabel,
      imageSize: preset.imageSize,
      prompt: preset.prompt,
      referenceImages,
      warnings: preset.warnings,
    },
  });
}

async function handleApiSaveKey(req, res) {
  const body = await readJsonBody(req);
  const apiKey = String(body.apiKey || '').trim();
  const keyError = validateApiKey(apiKey);
  if (keyError) {
    json(res, 400, { ok: false, message: keyError });
    return;
  }

  await ensureFolders();
  await fsp.writeFile(path.join(APP_DIR, 'config', 'api_key.txt'), apiKey, 'utf8');
  json(res, 200, { ok: true, message: 'API Key 已保存。' });
}

async function handleApiGenerate(req, res) {
  const body = await readJsonBody(req);
  const apiKey = String(body.apiKey || '').trim();
  const prompt = String(body.prompt || '').trim();
  const mode = String(body.mode || 't2i').toLowerCase() === 'i2i' ? 'i2i' : 't2i';
  const ratioLabel = String(body.ratioLabel || '1:1').trim() || '1:1';
  const imageSize = String(body.imageSize || '2880x2880').trim() || '2880x2880';

  const keyError = validateApiKey(apiKey);
  if (keyError) {
    json(res, 400, { ok: false, message: keyError });
    return;
  }
  if (!prompt) {
    json(res, 400, { ok: false, message: '提示词不能为空。' });
    return;
  }

  await ensureFolders();

  const configKeyFile = path.join(APP_DIR, 'config', 'api_key.txt');
  const promptFile = path.join(APP_DIR, 'temp', 'current_prompt.txt');
  const refsFile = path.join(APP_DIR, 'temp', 'session_references.txt');

  await fsp.writeFile(configKeyFile, apiKey, 'utf8');
  await fsp.writeFile(promptFile, prompt, 'utf8');

  let referencePaths = [];
  if (mode === 'i2i') {
    referencePaths = await saveReferences(body.referenceImages);
    if (referencePaths.length) {
      await fsp.writeFile(refsFile, referencePaths.join('\n'), 'utf8');
    } else {
      try { await fsp.unlink(refsFile); } catch {}
    }
  } else {
    try { await fsp.unlink(refsFile); } catch {}
  }

  const startedAt = Date.now();
  const timeoutMs = Number(process.env.GENERATE_TIMEOUT_MS || 480000);
  const child = spawn(process.execPath, ['generate-image-unified-mode.js'], {
    cwd: APP_DIR,
    env: {
      ...process.env,
      XAI_API_KEY: apiKey,
      WORK_MODE: mode,
      RATIO_LABEL: ratioLabel,
      IMAGE_SIZE: imageSize,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stdout = '';
  let stderr = '';
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    try { child.kill('SIGKILL'); } catch {}
  }, timeoutMs);

  child.stdout.on('data', (chunk) => { stdout += chunk.toString(); });
  child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });

  const exitCode = await new Promise((resolve) => {
    child.on('close', (code) => resolve(code ?? 1));
  });
  clearTimeout(timeout);

  let outputPath = parseOutputPath(stdout);
  if (!outputPath) {
    outputPath = latestOutputAfter(startedAt);
  }

  const outputRelativePath = outputPath && isInsideApp(outputPath) ? path.relative(APP_DIR, outputPath) : '';

  const ok = exitCode === 0 && !timedOut;
  let message = '';
  if (timedOut) {
    message = `生成超时（>${Math.floor(timeoutMs / 1000)} 秒），请重试或缩短提示词。`;
  } else if (!ok) {
    const shortErr = String(stderr || '').trim().split(/\r?\n/).slice(0, 4).join('\n');
    message = shortErr || `生成失败，退出码 ${exitCode}`;
  }

  if (ok && outputPath) {
    writeLastOutputPath(APP_DIR, outputPath);
  }

  json(res, 200, {
    ok,
    message,
    data: {
      exitCode,
      timedOut,
      stdout,
      stderr,
      outputPath: outputRelativePath,
      outputUrl: outputRelativePath ? `/api/image?path=${encodeURIComponent(outputRelativePath)}` : '',
      referenceCount: referencePaths.length,
    },
  });
}

async function handleApiOpenDir(req, res) {
  const body = await readJsonBody(req);
  const kind = String(body.kind || '').trim();
  const map = {
    history: path.join(APP_DIR, 'history'),
    outputs: path.join(APP_DIR, 'outputs'),
  };
  const target = map[kind];
  if (!target) {
    json(res, 400, { ok: false, message: '目录类型无效。' });
    return;
  }

  await ensureFolders();
  openPathInOS(target);
  json(res, 200, { ok: true, message: '目录已打开。' });
}

async function handleApiImage(urlObj, res) {
  const target = String(urlObj.searchParams.get('path') || '');
  if (!target) {
    text(res, 400, 'Missing path');
    return;
  }

  const resolved = path.resolve(APP_DIR, target);
  if (!isInsideApp(resolved) || !fs.existsSync(resolved)) {
    text(res, 404, 'Not found');
    return;
  }

  const ext = path.extname(resolved).toLowerCase();
  const mime = MIME_TYPES[ext] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': mime });
  fs.createReadStream(resolved).pipe(res);
}

function serveStatic(reqPath, res) {
  const cleanPath = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
  let filePath = path.join(WEB_DIR, cleanPath);
  filePath = path.normalize(filePath);

  if (!filePath.startsWith(WEB_DIR)) {
    text(res, 403, 'Forbidden');
    return;
  }
  if (!fs.existsSync(filePath)) {
    text(res, 404, 'Not found');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME_TYPES[ext] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': mime });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    const urlObj = new URL(req.url || '/', 'http://127.0.0.1');

    if (req.method === 'GET' && urlObj.pathname === '/api/state') {
      await handleApiState(res);
      return;
    }

    if (req.method === 'POST' && urlObj.pathname === '/api/save-key') {
      await handleApiSaveKey(req, res);
      return;
    }

    if (req.method === 'POST' && urlObj.pathname === '/api/apply-preset') {
      await handleApiApplyPreset(req, res);
      return;
    }

    if (req.method === 'POST' && urlObj.pathname === '/api/generate') {
      await handleApiGenerate(req, res);
      return;
    }

    if (req.method === 'POST' && urlObj.pathname === '/api/open-dir') {
      await handleApiOpenDir(req, res);
      return;
    }

    if (req.method === 'GET' && urlObj.pathname === '/api/image') {
      await handleApiImage(urlObj, res);
      return;
    }

    if (req.method === 'GET') {
      serveStatic(urlObj.pathname, res);
      return;
    }

    text(res, 404, 'Not found');
  } catch (error) {
    json(res, 500, { ok: false, message: error.message || 'Server error' });
  }
});

function listen(port) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve();
    });
  });
}

(async () => {
  let port = DEFAULT_PORT;
  for (let i = 0; i < 12; i += 1) {
    try {
      await listen(port);
      break;
    } catch (error) {
      if (error.code !== 'EADDRINUSE') throw error;
      port += 1;
    }
  }

  const url = `http://127.0.0.1:${port}`;
  console.log(`[Launcher GUI] ${url}`);
  openBrowser(url);
})();
