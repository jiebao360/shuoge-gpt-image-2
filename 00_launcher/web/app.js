const state = {
  mode: 't2i',
  promptMode: '新增长提示词',
  ratioLabel: '1:1',
  imageSize: '2880x2880',
  ratios: [],
  presets: [],
  lastOutputPath: '',
  lastPrompt: '',
  refs: [],
  selectedRefId: '',
  busy: false,
};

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

const el = {
  modeStatus: document.querySelector('#modeStatus'),
  topGenerate: document.querySelector('#topGenerate'),
  openHistory: document.querySelector('#openHistory'),
  openOutputs: document.querySelector('#openOutputs'),
  modeTiles: document.querySelector('#modeTiles'),
  promptBox: document.querySelector('#promptBox'),
  promptCount: document.querySelector('#promptCount'),
  ratioGrid: document.querySelector('#ratioGrid'),
  customSize: document.querySelector('#customSize'),
  useCustomSize: document.querySelector('#useCustomSize'),
  presetSelect: document.querySelector('#presetSelect'),
  applyPreset: document.querySelector('#applyPreset'),
  includeLastOutput: document.querySelector('#includeLastOutput'),
  presetDesc: document.querySelector('#presetDesc'),
  presetLastOutput: document.querySelector('#presetLastOutput'),
  logBox: document.querySelector('#logBox'),
  previewImage: document.querySelector('#previewImage'),
  outputPath: document.querySelector('#outputPath'),
  modeT2I: document.querySelector('#modeT2I'),
  modeI2I: document.querySelector('#modeI2I'),
  reuseLastPrompt: document.querySelector('#reuseLastPrompt'),
  shortPrompt: document.querySelector('#shortPrompt'),
  editLastPrompt: document.querySelector('#editLastPrompt'),
  newLongPrompt: document.querySelector('#newLongPrompt'),
  importTxt: document.querySelector('#importTxt'),
  txtFileInput: document.querySelector('#txtFileInput'),
  apiKeyInput: document.querySelector('#apiKeyInput'),
  saveKey: document.querySelector('#saveKey'),
  addRef: document.querySelector('#addRef'),
  viewRef: document.querySelector('#viewRef'),
  removeRef: document.querySelector('#removeRef'),
  moveRefUp: document.querySelector('#moveRefUp'),
  moveRefDown: document.querySelector('#moveRefDown'),
  refFileInput: document.querySelector('#refFileInput'),
  refDropZone: document.querySelector('#refDropZone'),
  refList: document.querySelector('#refList'),
  progressText: document.querySelector('#progressText'),
  progressInner: document.querySelector('#progressInner'),
};

function log(message) {
  const time = new Date().toLocaleTimeString();
  el.logBox.textContent += `\n[${time}] ${message}`;
  el.logBox.scrollTop = el.logBox.scrollHeight;
}

function setProgress(value, text) {
  const n = Math.max(0, Math.min(100, value));
  el.progressInner.style.width = `${n}%`;
  if (text) el.progressText.textContent = text;
}

function setBusy(busy) {
  state.busy = busy;
  el.topGenerate.disabled = busy;
  el.modeT2I.disabled = busy;
  el.modeI2I.disabled = busy;
}

function refreshPromptCount() {
  const text = el.promptBox.value || '';
  const chars = text.length;
  const lines = text.length ? text.split(/\r?\n/).length : 1;
  el.promptCount.textContent = `${chars} 字 · ${lines} 行`;
}

function refreshModeUI() {
  const isT2I = state.mode === 't2i';
  el.modeStatus.textContent = `● 当前：${isT2I ? '文生图' : '图生图'}`;
  el.modeT2I.classList.toggle('btn-active', isT2I);
  el.modeI2I.classList.toggle('btn-active', !isT2I);

  const tiles = [...el.modeTiles.querySelectorAll('.tile')];
  for (const tile of tiles) {
    const active = tile.dataset.mode === state.mode || (tile.dataset.kind === 'long' && state.promptMode === '新增长提示词');
    tile.classList.toggle('active', active);
  }
}

function getSelectedPreset() {
  const presetId = el.presetSelect.value;
  return state.presets.find((item) => item.id === presetId) || null;
}

function setMode(mode) {
  state.mode = mode === 'i2i' ? 'i2i' : 't2i';
  refreshModeUI();
  log(`已切换到${state.mode === 't2i' ? '文生图' : '图生图'}。`);
}

function setPromptMode(mode) {
  state.promptMode = mode;
  refreshModeUI();
}

function createTile({ title, desc, mode, kind }) {
  const button = document.createElement('button');
  button.className = 'tile';
  button.dataset.mode = mode || '';
  button.dataset.kind = kind || '';
  button.innerHTML = `<strong>${title}</strong><small>${desc}</small>`;
  return button;
}

function renderTiles() {
  const items = [
    { title: '文生图', desc: '清空本轮参考图，只按提示词生成。', mode: 't2i' },
    { title: '图生图', desc: '拖入多张参考图并保持顺序。', mode: 'i2i' },
    { title: '长提示词', desc: '适合中文长文本，不再依赖 CMD 粘贴。', kind: 'long' },
    { title: 'API Key', desc: '写入 config/api_key.txt。', kind: 'key' },
  ];

  for (const item of items) {
    const tile = createTile(item);
    tile.addEventListener('click', () => {
      if (item.mode) setMode(item.mode);
      if (item.kind === 'long') {
        setPromptMode('新增长提示词');
        el.promptBox.focus();
      }
      if (item.kind === 'key') {
        el.apiKeyInput.focus();
      }
    });
    el.modeTiles.appendChild(tile);
  }
}

function createRatioButton(ratio) {
  const button = document.createElement('button');
  button.className = 'btn ratio-btn';
  button.textContent = `${ratio.label}\n${ratio.size}`;
  button.addEventListener('click', () => {
    state.ratioLabel = ratio.label;
    state.imageSize = ratio.size;
    renderRatios();
    log(`尺寸已切换为 ${ratio.label} · ${ratio.size}`);
  });
  return button;
}

function renderRatios() {
  el.ratioGrid.innerHTML = '';
  for (const ratio of state.ratios) {
    const button = createRatioButton(ratio);
    if (ratio.label === state.ratioLabel && ratio.size === state.imageSize) {
      button.classList.add('btn-active');
    }
    el.ratioGrid.appendChild(button);
  }
}

function renderPresetStatus() {
  const preset = getSelectedPreset();
  if (!preset) {
    el.presetDesc.textContent = '当前没有可用项目预设。';
    el.presetLastOutput.textContent = '';
    return;
  }

  el.presetDesc.textContent = preset.description || `${preset.ratioLabel} · ${preset.imageSize}`;

  if (!state.lastOutputPath) {
    el.presetLastOutput.textContent = '未找到上一版成图，勾选后也只会恢复前两张参考图。';
    return;
  }

  const fileName = state.lastOutputPath.split(/[\\/]/).pop();
  el.presetLastOutput.textContent = `可选第 3 张参考图：${fileName}`;
}

function renderPresets() {
  el.presetSelect.innerHTML = '';
  if (!state.presets.length) {
    const option = document.createElement('option');
    option.value = '';
    option.textContent = '暂无预设';
    el.presetSelect.appendChild(option);
    el.presetSelect.disabled = true;
    el.applyPreset.disabled = true;
    renderPresetStatus();
    return;
  }

  el.presetSelect.disabled = false;
  el.applyPreset.disabled = false;

  for (const preset of state.presets) {
    const option = document.createElement('option');
    option.value = preset.id;
    option.textContent = preset.name;
    el.presetSelect.appendChild(option);
  }

  if (!el.presetSelect.value) {
    el.presetSelect.value = state.presets[0].id;
  }

  const preset = getSelectedPreset();
  el.includeLastOutput.checked = Boolean(preset?.defaultIncludeLastOutput);
  renderPresetStatus();
}

function selectRef(id) {
  state.selectedRefId = id;
  renderRefs();
}

function getSelectedRefIndex() {
  return state.refs.findIndex((item) => item.id === state.selectedRefId);
}

function renderRefs() {
  el.refList.innerHTML = '';
  for (const ref of state.refs) {
    const div = document.createElement('div');
    div.className = 'ref-item';
    if (ref.id === state.selectedRefId) div.classList.add('active');
    div.innerHTML = `<img src="${ref.previewUrl}" alt="ref"/><p>${ref.name}</p>`;
    div.addEventListener('click', () => selectRef(ref.id));
    div.addEventListener('dblclick', () => window.open(ref.previewUrl, '_blank'));
    el.refList.appendChild(div);
  }
}

function makeRefItem({ name, previewUrl, file = null, dataUrl = '' }) {
  return {
    id: `${Date.now()}_${Math.random().toString(16).slice(2, 8)}`,
    name,
    previewUrl,
    file,
    dataUrl,
  };
}

function addFiles(files) {
  const arr = [...files].filter((file) => /image\/(png|jpeg|webp)/.test(file.type));
  for (const file of arr) {
    state.refs.push(makeRefItem({ name: file.name, previewUrl: URL.createObjectURL(file), file }));
  }
  if (arr.length) {
    setMode('i2i');
    if (!state.selectedRefId && state.refs.length) state.selectedRefId = state.refs[0].id;
    renderRefs();
    log(`已添加 ${arr.length} 张参考图。`);
  }
}

async function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('读取文件失败'));
    reader.readAsDataURL(file);
  });
}

async function buildReferencePayload() {
  const list = [];
  for (const ref of state.refs) {
    let dataUrl = ref.dataUrl;
    if (!dataUrl && ref.file) {
      dataUrl = await fileToDataUrl(ref.file);
    }
    if (dataUrl) {
      list.push({ name: ref.name, dataUrl });
    }
  }
  return list;
}

async function fetchJson(url, options = {}) {
  let resp;
  try {
    resp = await fetch(url, {
      method: options.method || 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
  } catch (error) {
    throw new Error('无法连接本地服务。请重新启动 `00_launcher/启动器_web.command`，再刷新页面。');
  }
  let data = {};
  try {
    data = await resp.json();
  } catch {
    throw new Error('本地服务返回异常，请重启面板后重试。');
  }
  if (!resp.ok || !data.ok) {
    throw new Error(data.message || '请求失败');
  }
  return data;
}

async function openDir(kind) {
  await fetchJson('/api/open-dir', { method: 'POST', body: { kind } });
}

async function loadState() {
  const result = await fetchJson('/api/state');
  const data = result.data;
  state.ratios = data.ratioPresets || [];
  state.presets = data.projectPresets || [];
  state.lastOutputPath = data.lastOutputPath || '';
  state.lastPrompt = data.lastPrompt || '';
  el.apiKeyInput.value = data.apiKey || '';
  if (state.lastPrompt) {
    el.promptBox.value = state.lastPrompt;
  }
  renderPresets();
  renderRatios();
  refreshPromptCount();
  refreshModeUI();
  log('已加载本地配置。');
}

async function saveKey() {
  const apiKey = el.apiKeyInput.value.trim();
  const keyError = validateApiKey(apiKey);
  if (keyError) {
    log(keyError);
    return;
  }
  log('正在保存 API Key...');
  try {
    await fetchJson('/api/save-key', { method: 'POST', body: { apiKey } });
    log('API Key 已保存。');
  } catch (error) {
    log(`保存失败：${error.message}`);
  }
}

async function applySelectedPreset() {
  const preset = getSelectedPreset();
  if (!preset) {
    log('当前没有可恢复的项目预设。');
    return;
  }

  log(`正在恢复项目预设：${preset.name}`);

  try {
    const result = await fetchJson('/api/apply-preset', {
      method: 'POST',
      body: {
        presetId: preset.id,
        includeLastOutput: el.includeLastOutput.checked,
      },
    });

    const data = result.data;
    state.mode = data.mode;
    state.ratioLabel = data.ratioLabel;
    state.imageSize = data.imageSize;
    el.promptBox.value = data.prompt || '';
    refreshPromptCount();

    state.refs = (data.referenceImages || []).map((item) => makeRefItem({
      name: item.name,
      previewUrl: item.dataUrl,
      dataUrl: item.dataUrl,
    }));
    state.selectedRefId = state.refs[0]?.id || '';

    renderRatios();
    refreshModeUI();
    renderRefs();

    log(`已恢复预设：${data.presetName} · ${data.ratioLabel} · ${state.refs.length} 张参考图`);
    for (const warning of data.warnings || []) {
      log(`提示：${warning}`);
    }
  } catch (error) {
    log(`恢复预设失败：${error.message}`);
  }
}

async function generate() {
  const apiKey = el.apiKeyInput.value.trim();
  const prompt = el.promptBox.value.trim();
  const keyError = validateApiKey(apiKey);
  if (keyError) {
    log(keyError);
    return;
  }
  if (!prompt) {
    log('提示词不能为空。');
    return;
  }

  setBusy(true);
  setProgress(8, '运行中：整理参数');
  log(`开始生成：${state.ratioLabel} · ${state.imageSize}`);

  let progressTimer = null;
  try {
    const referenceImages = state.mode === 'i2i' ? await buildReferencePayload() : [];

    setProgress(28, '运行中：上传参数与参考图');
    progressTimer = setInterval(() => {
      const current = Number(el.progressInner.style.width.replace('%', '')) || 28;
      const next = Math.min(92, current + 3);
      setProgress(next, `运行中：等待模型返回 ${next}%`);
    }, 900);

    const resp = await fetch('/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        apiKey,
        prompt,
        mode: state.mode,
        ratioLabel: state.ratioLabel,
        imageSize: state.imageSize,
        referenceImages,
      }),
    });
    const result = await resp.json();
    if (!resp.ok) {
      throw new Error(result.message || '生成请求失败');
    }

    const payload = result.data;
    const ok = result.ok && payload.exitCode === 0;

    if (payload.stdout?.trim()) {
      log(payload.stdout.trim());
    }
    if (payload.stderr?.trim()) {
      log(payload.stderr.trim());
    }

    if (ok) {
      setProgress(100, '完成：已生成图片');
      if (payload.outputUrl) {
        el.previewImage.src = `${payload.outputUrl}&t=${Date.now()}`;
      }
      el.outputPath.textContent = payload.outputPath || '';
      state.lastPrompt = prompt;
      log(`生成完成：${payload.outputPath || '已生成，但未识别输出路径'}`);
      return;
    }

    setProgress(0, '生成失败');
    if (result.message) {
      log(`错误信息：${result.message}`);
    }
    log(`生成失败，退出码：${payload.exitCode}`);
  } catch (error) {
    setProgress(0, '生成失败');
    log(`生成失败：${error.message}`);
  } finally {
    if (progressTimer) clearInterval(progressTimer);
    setBusy(false);
  }
}

function wirePromptActions() {
  el.reuseLastPrompt.addEventListener('click', () => {
    setPromptMode('复用上次');
    if (!state.lastPrompt) {
      log('没有找到上次提示词。');
      return;
    }
    el.promptBox.value = state.lastPrompt;
    refreshPromptCount();
    log('已加载上次提示词。');
  });

  el.shortPrompt.addEventListener('click', () => {
    setPromptMode('短提示词');
    el.promptBox.focus();
  });

  el.editLastPrompt.addEventListener('click', () => {
    setPromptMode('编辑上次');
    if (!state.lastPrompt) {
      log('没有找到上次提示词。');
      return;
    }
    el.promptBox.value = state.lastPrompt;
    el.promptBox.focus();
    refreshPromptCount();
  });

  el.newLongPrompt.addEventListener('click', () => {
    setPromptMode('新增长提示词');
    el.promptBox.focus();
  });

  el.importTxt.addEventListener('click', () => el.txtFileInput.click());
  el.txtFileInput.addEventListener('change', async () => {
    const file = el.txtFileInput.files?.[0];
    if (!file) return;
    const text = await file.text();
    el.promptBox.value = text;
    refreshPromptCount();
    setPromptMode('导入 TXT');
    log(`已导入提示词文件：${file.name}`);
    el.txtFileInput.value = '';
  });
}

function wireRefActions() {
  el.addRef.addEventListener('click', () => el.refFileInput.click());
  el.refFileInput.addEventListener('change', () => {
    if (el.refFileInput.files?.length) {
      addFiles(el.refFileInput.files);
    }
    el.refFileInput.value = '';
  });

  el.removeRef.addEventListener('click', () => {
    const index = getSelectedRefIndex();
    if (index < 0) return;
    state.refs.splice(index, 1);
    state.selectedRefId = state.refs[index]?.id || state.refs[index - 1]?.id || '';
    renderRefs();
  });

  el.moveRefUp.addEventListener('click', () => {
    const index = getSelectedRefIndex();
    if (index <= 0) return;
    const [item] = state.refs.splice(index, 1);
    state.refs.splice(index - 1, 0, item);
    renderRefs();
  });

  el.moveRefDown.addEventListener('click', () => {
    const index = getSelectedRefIndex();
    if (index < 0 || index >= state.refs.length - 1) return;
    const [item] = state.refs.splice(index, 1);
    state.refs.splice(index + 1, 0, item);
    renderRefs();
  });

  el.viewRef.addEventListener('click', () => {
    const index = getSelectedRefIndex();
    if (index < 0) return;
    window.open(state.refs[index].previewUrl, '_blank');
  });

  el.refDropZone.addEventListener('dragover', (event) => {
    event.preventDefault();
    el.refDropZone.classList.add('dragover');
  });

  el.refDropZone.addEventListener('dragleave', () => {
    el.refDropZone.classList.remove('dragover');
  });

  el.refDropZone.addEventListener('drop', (event) => {
    event.preventDefault();
    el.refDropZone.classList.remove('dragover');
    if (event.dataTransfer?.files?.length) {
      addFiles(event.dataTransfer.files);
    }
  });

  document.addEventListener('paste', async (event) => {
    const items = [...(event.clipboardData?.items || [])];
    const imageItems = items.filter((item) => item.type.startsWith('image/'));
    if (!imageItems.length) return;

    for (const item of imageItems) {
      const file = item.getAsFile();
      if (!file) continue;
      const dataUrl = await fileToDataUrl(file);
      const previewUrl = URL.createObjectURL(file);
      state.refs.push(makeRefItem({ name: `paste_${Date.now()}.png`, previewUrl, file, dataUrl }));
    }

    setMode('i2i');
    if (!state.selectedRefId && state.refs.length) state.selectedRefId = state.refs[0].id;
    renderRefs();
    log('已从剪贴板添加参考图。');
  });
}

function wireMainActions() {
  el.promptBox.addEventListener('input', refreshPromptCount);
  el.topGenerate.addEventListener('click', generate);
  el.modeT2I.addEventListener('click', () => setMode('t2i'));
  el.modeI2I.addEventListener('click', () => setMode('i2i'));
  el.presetSelect.addEventListener('change', () => {
    const preset = getSelectedPreset();
    el.includeLastOutput.checked = Boolean(preset?.defaultIncludeLastOutput);
    renderPresetStatus();
  });
  el.includeLastOutput.addEventListener('change', renderPresetStatus);
  el.applyPreset.addEventListener('click', () => {
    applySelectedPreset().catch((error) => log(`恢复预设失败：${error.message}`));
  });
  el.saveKey.addEventListener('click', () => {
    saveKey().catch((error) => log(`保存失败：${error.message}`));
  });

  el.openHistory.addEventListener('click', () => {
    openDir('history')
      .then(() => log('已打开 history 目录。'))
      .catch((error) => log(`打开 history 目录失败：${error.message}`));
  });

  el.openOutputs.addEventListener('click', () => {
    openDir('outputs')
      .then(() => log('已打开 outputs 目录。'))
      .catch((error) => log(`打开 outputs 目录失败：${error.message}`));
  });

  el.useCustomSize.addEventListener('click', () => {
    const value = el.customSize.value.trim();
    if (!/^\d+x\d+$/i.test(value)) {
      log('自定义尺寸格式错误，应为 1200x1600。');
      return;
    }
    state.ratioLabel = 'custom';
    state.imageSize = value;
    renderRatios();
    log(`已设置自定义尺寸：${value}`);
  });
}

function boot() {
  renderTiles();
  wireMainActions();
  wirePromptActions();
  wireRefActions();

  loadState().catch((error) => {
    log(`初始化失败：${error.message}`);
  });
}

boot();
