import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import {
  composePresetPrompt,
  materializePreset,
} from '../00_launcher/project_presets.mjs';

async function withTempAppDir(run) {
  const appDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'preset-app-'));
  try {
    await fsp.mkdir(path.join(appDir, 'config', 'project_presets'), { recursive: true });
    await fsp.mkdir(path.join(appDir, 'temp', 'gpt2_refs'), { recursive: true });
    await fsp.mkdir(path.join(appDir, 'outputs'), { recursive: true });
    await run(appDir);
  } finally {
    await fsp.rm(appDir, { recursive: true, force: true });
  }
}

test('composePresetPrompt removes optional image 3 blocks when disabled', () => {
  const prompt = composePresetPrompt(
    'A\n{{OPTIONAL_IMAGE3_INPUT}}\nB\n{{OPTIONAL_IMAGE3_USAGE}}\nC',
    { includeLastOutput: false },
  );

  assert.equal(prompt, 'A\n\nB\n\nC');
});

test('materializePreset keeps key/info/previous-output order for 御膳礼宾', async () => {
  await withTempAppDir(async (appDir) => {
    const presetFile = path.join(appDir, 'config', 'project_presets.json');
    const promptFile = path.join(appDir, 'config', 'project_presets', 'yushan-libin.prompt.txt');
    const keyRef = path.join(appDir, 'temp', 'gpt2_refs', 'key_refs.png');
    const infoRef = path.join(appDir, 'temp', 'gpt2_refs', 'info_refs.png');
    const lastOutput = path.join(appDir, 'outputs', 'last-pass.png');

    await fsp.writeFile(promptFile, [
      'Image 1',
      'Image 2',
      '{{OPTIONAL_IMAGE3_INPUT}}',
      '{{OPTIONAL_IMAGE3_USAGE}}',
      '- Keep safe margins.',
      '- Never place text on the product silhouette.',
    ].join('\n'));
    await fsp.writeFile(presetFile, JSON.stringify({
      version: 1,
      presets: [
        {
          id: 'yushan-libin',
          name: '御膳礼宾',
          mode: 'i2i',
          ratioLabel: '1:3',
          imageSize: '1536x4608',
          promptTemplateFile: 'config/project_presets/yushan-libin.prompt.txt',
          defaultIncludeLastOutput: true,
          baseReferences: [
            { name: 'key_refs.png', path: 'temp/gpt2_refs/key_refs.png' },
            { name: 'info_refs.png', path: 'temp/gpt2_refs/info_refs.png' },
          ],
        },
      ],
    }, null, 2));
    await fsp.writeFile(keyRef, Buffer.from('key'));
    await fsp.writeFile(infoRef, Buffer.from('info'));
    await fsp.writeFile(lastOutput, Buffer.from('last'));

    const preset = materializePreset(appDir, 'yushan-libin', {
      includeLastOutput: true,
      lastOutputPath: lastOutput,
    });

    assert.equal(preset.mode, 'i2i');
    assert.equal(preset.ratioLabel, '1:3');
    assert.equal(preset.imageSize, '1536x4608');
    assert.equal(preset.references.length, 3);
    assert.deepEqual(
      preset.references.map((item) => path.basename(item.fullPath)),
      ['key_refs.png', 'info_refs.png', 'last-pass.png'],
    );
    assert.match(preset.prompt, /Image 3/);
    assert.match(preset.prompt, /Never place text on the product silhouette/);
    assert.equal(preset.warnings.length, 0);
  });
});

test('materializePreset falls back to two refs when previous output is unavailable', async () => {
  await withTempAppDir(async (appDir) => {
    const presetFile = path.join(appDir, 'config', 'project_presets.json');
    const promptFile = path.join(appDir, 'config', 'project_presets', 'yushan-libin.prompt.txt');
    const keyRef = path.join(appDir, 'temp', 'gpt2_refs', 'key_refs.png');
    const infoRef = path.join(appDir, 'temp', 'gpt2_refs', 'info_refs.png');

    await fsp.writeFile(promptFile, 'A\n{{OPTIONAL_IMAGE3_INPUT}}\n{{OPTIONAL_IMAGE3_USAGE}}\nB');
    await fsp.writeFile(presetFile, JSON.stringify({
      version: 1,
      presets: [
        {
          id: 'yushan-libin',
          name: '御膳礼宾',
          mode: 'i2i',
          ratioLabel: '1:3',
          imageSize: '1536x4608',
          promptTemplateFile: 'config/project_presets/yushan-libin.prompt.txt',
          baseReferences: [
            { name: 'key_refs.png', path: 'temp/gpt2_refs/key_refs.png' },
            { name: 'info_refs.png', path: 'temp/gpt2_refs/info_refs.png' },
          ],
        },
      ],
    }, null, 2));
    fs.writeFileSync(keyRef, Buffer.from('key'));
    fs.writeFileSync(infoRef, Buffer.from('info'));

    const preset = materializePreset(appDir, 'yushan-libin', {
      includeLastOutput: true,
      lastOutputPath: path.join(appDir, 'outputs', 'missing.png'),
    });

    assert.equal(preset.references.length, 2);
    assert.doesNotMatch(preset.prompt, /Image 3/);
    assert.equal(preset.warnings.length, 1);
    assert.match(preset.warnings[0], /上一版成图/);
  });
});
