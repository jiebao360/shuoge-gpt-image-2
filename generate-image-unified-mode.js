import fs from "node:fs";
import path from "node:path";

const apiKey = process.env.XAI_API_KEY;
const requestedSize = process.env.IMAGE_SIZE || "1024x1024";
const ratioLabel = process.env.RATIO_LABEL || "1:1";
const workMode = (process.env.WORK_MODE || "t2i").toLowerCase();

const refsListFile = path.join(process.cwd(), "temp", "session_references.txt");
const currentPromptFile = path.join(process.cwd(), "temp", "current_prompt.txt");
const lastPromptFile = path.join(process.cwd(), "config", "last_prompt.txt");

if (!apiKey) {
  console.error("ERROR: XAI_API_KEY is empty.");
  process.exit(1);
}

function readPrompt() {
  if (fs.existsSync(currentPromptFile)) {
    const p = fs.readFileSync(currentPromptFile, "utf8").replace(/^\uFEFF/, "").trim();
    if (p) return p;
  }
  return "Generate an image based on the prompt.";
}

const prompt = readPrompt();

function pad(n) {
  return String(n).padStart(2, "0");
}

function now() {
  return new Date();
}

function getDateFolderName() {
  const d = now();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function getTimeFileName() {
  const d = now();
  return `${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
}

function getTimeStamp() {
  const d = now();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function safeFolderName(text) {
  return String(text)
    .replaceAll(":", "x")
    .replaceAll("/", "-")
    .replaceAll("\\", "-")
    .replaceAll(" ", "");
}

function normalizeOnePath(p) {
  if (!p) return "";
  let s = String(p).trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    s = s.slice(1, -1);
  }
  return s.trim();
}

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  return null;
}

function parseSize(size) {
  const m = String(size).trim().match(/^(\d+)x(\d+)$/i);
  if (!m) return null;
  return { width: Number(m[1]), height: Number(m[2]) };
}

function ensureMinPixelBudget(size) {
  const parsed = parseSize(size);
  const minPixels = 1048576;

  if (!parsed) {
    return {
      requested: "1024x1024",
      actual: "1024x1024",
      note: ""
    };
  }

  const pixels = parsed.width * parsed.height;
  if (pixels >= minPixels) {
    return {
      requested: `${parsed.width}x${parsed.height}`,
      actual: `${parsed.width}x${parsed.height}`,
      note: ""
    };
  }

  const scale = Math.sqrt(minPixels / pixels);
  const newWidth = Math.ceil(parsed.width * scale);
  const newHeight = Math.ceil(parsed.height * scale);

  return {
    requested: `${parsed.width}x${parsed.height}`,
    actual: `${newWidth}x${newHeight}`,
    note: `Selected size ${parsed.width}x${parsed.height} was below the minimum pixel budget, so it was upgraded to ${newWidth}x${newHeight}.`
  };
}

const sizeInfo = ensureMinPixelBudget(requestedSize);

function loadReferencePathsFromFile() {
  if (workMode !== "i2i") return [];
  if (!fs.existsSync(refsListFile)) return [];

  const raw = fs.readFileSync(refsListFile, "utf8");
  const lines = raw.split(/\r?\n/).map(normalizeOnePath).filter(Boolean);

  const seen = new Set();
  const results = [];

  for (const p of lines) {
    const normalized = normalizeOnePath(p);
    if (!normalized || seen.has(normalized)) continue;

    if (!fs.existsSync(normalized)) {
      console.warn(`WARNING: File not found, skipped: ${normalized}`);
      continue;
    }

    const mime = getMimeType(normalized);
    if (!mime) {
      console.warn(`WARNING: Unsupported image format, skipped: ${normalized}`);
      continue;
    }

    results.push({
      file: path.basename(normalized),
      fullPath: normalized,
      mimeType: mime,
    });
    seen.add(normalized);
  }

  return results;
}

function imageFileToDataUrl(filePath, mimeType) {
  const base64 = fs.readFileSync(filePath).toString("base64");
  return `data:${mimeType};base64,${base64}`;
}

function getReferenceOrderText(files) {
  if (!files.length) return "No reference images.";
  return files.map((item, index) => `Image ${index + 1} = ${item.file}`).join("\n");
}

function getPromptPreview(text, maxLen = 300) {
  const cleaned = String(text).replace(/\s+/g, " ").trim();
  if (cleaned.length <= maxLen) return cleaned;
  return cleaned.slice(0, maxLen) + " ... [preview truncated, full prompt saved]";
}

function getPromptLineCount(text) {
  return String(text).split(/\r?\n/).length;
}

function savePromptCopy() {
  const dir = path.join(process.cwd(), "history", "prompt_files", getDateFolderName());
  fs.mkdirSync(dir, { recursive: true });

  const filePath = path.join(dir, `${getTimeFileName()}_prompt.txt`);
  fs.writeFileSync(filePath, prompt, "utf8");
  return filePath;
}

function buildFullPrompt(files) {
  let rules =
    `\n\nMode: ${workMode === "i2i" ? "Image to Image" : "Text to Image"}.` +
    `\nRequested ratio: ${ratioLabel}.` +
    `\nRequested size: ${sizeInfo.requested}.` +
    `\nActual API size: ${sizeInfo.actual}.` +
    `\nPlease compose according to this ratio.`;

  if (workMode === "i2i") {
    rules +=
      "\n\nReference image order:\n" +
      getReferenceOrderText(files) +
      "\n\nReference rules:\n" +
      "1. The first dragged image is Image 1, the second is Image 2, and so on.\n" +
      "2. Do not assume image roles automatically. Follow the user's prompt about each image.\n" +
      "3. If the user says one image is the main product reference, keep that product's shape, color, structure, button, blade, screen, and proportions.\n" +
      "4. Do not invent unrelated logos or watermarks.";
  } else {
    rules +=
      "\n\nNo reference images are provided. Generate only from the text prompt.\n" +
      "Do not add unrelated logos or watermarks.";
  }

  return prompt + rules;
}

function appendHistory({ files, outputPath, success, errorMessage, promptCopyPath }) {
  const historyDir = path.join(process.cwd(), "history");
  fs.mkdirSync(historyDir, { recursive: true });

  const historyPath = path.join(historyDir, `${getDateFolderName()}_prompts.txt`);

  const entry =
`==============================
Time: ${getTimeStamp()}
Mode: ${workMode === "i2i" ? "Image to Image" : "Text to Image"}
Status: ${success ? "Success" : "Failed"}
Ratio: ${ratioLabel}
Requested size: ${sizeInfo.requested}
Actual size: ${sizeInfo.actual}
Output: ${outputPath || "None"}
Prompt chars: ${prompt.length}
Prompt lines: ${getPromptLineCount(prompt)}
Prompt full copy: ${promptCopyPath || "None"}
Reference images:
${getReferenceOrderText(files)}

Prompt preview:
${getPromptPreview(prompt, 500)}

${sizeInfo.note ? `Size note:\n${sizeInfo.note}\n` : ""}
${errorMessage ? `Error:\n${errorMessage}\n` : ""}

`;

  fs.appendFileSync(historyPath, entry, "utf8");
}

function saveLastPrompt() {
  fs.mkdirSync(path.join(process.cwd(), "config"), { recursive: true });
  fs.writeFileSync(lastPromptFile, prompt, "utf8");
}

function findImageBase64(obj) {
  if (!obj || typeof obj !== "object") return null;

  if (obj.type === "image_generation_call" && typeof obj.result === "string") return obj.result;
  if (typeof obj.b64_json === "string") return obj.b64_json;
  if (typeof obj.image_base64 === "string") return obj.image_base64;
  if (typeof obj.result === "string" && obj.result.length > 1000) return obj.result;

  for (const value of Object.values(obj)) {
    if (Array.isArray(value)) {
      for (const item of value) {
        const found = findImageBase64(item);
        if (found) return found;
      }
    } else if (value && typeof value === "object") {
      const found = findImageBase64(value);
      if (found) return found;
    }
  }
  return null;
}

try {
  const files = loadReferencePathsFromFile();
  const promptCopyPath = savePromptCopy();

  const content = [{ type: "input_text", text: buildFullPrompt(files) }];

  for (const item of files) {
    content.push({
      type: "input_image",
      image_url: imageFileToDataUrl(item.fullPath, item.mimeType),
    });
  }

  console.log("Generating image, please wait...");
  console.log("");
  console.log("Mode:", workMode === "i2i" ? "Image to Image" : "Text to Image");
  console.log("Ratio:", ratioLabel);
  console.log("Requested size:", sizeInfo.requested);
  console.log("Actual API size:", sizeInfo.actual);
  console.log("");
  console.log("Prompt stats:");
  console.log("Characters:", prompt.length);
  console.log("Lines:", getPromptLineCount(prompt));
  console.log("Full prompt copy:");
  console.log(promptCopyPath);
  console.log("");
  console.log("Prompt preview:");
  console.log(getPromptPreview(prompt, 300));
  console.log("");

  if (files.length) {
    console.log("Reference images:");
    console.log(getReferenceOrderText(files));
    console.log("");
  } else {
    console.log("No reference images provided for this round.");
    console.log("");
  }

  const response = await fetch("https://api-xai.ainaibahub.com//v1/responses", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "gpt-5.5",
      input: [{ role: "user", content }],
      tools: [
        {
          type: "image_generation",
          model: "gpt-image-2",
          size: sizeInfo.actual,
          quality: "high",
          output_format: "png",
        },
      ],
    }),
  });

  const text = await response.text();

  if (!response.ok) {
    const msg =
      `Request failed.\nHTTP status: ${response.status}\n${text}\n\n` +
      "If the error mentions size, try 1024x1024 / 1024x1536 / 1536x1024 first.";
    console.error(msg);
    appendHistory({ files, outputPath: "", success: false, errorMessage: msg, promptCopyPath });
    saveLastPrompt();
    process.exit(1);
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch {
    const msg = `The server did not return JSON.\n${text}`;
    console.error(msg);
    appendHistory({ files, outputPath: "", success: false, errorMessage: msg, promptCopyPath });
    saveLastPrompt();
    process.exit(1);
  }

  const imageBase64 = findImageBase64(data);
  if (!imageBase64) {
    const msg = "No image result found. Raw response:\n" + JSON.stringify(data, null, 2);
    console.error(msg);
    appendHistory({ files, outputPath: "", success: false, errorMessage: msg, promptCopyPath });
    saveLastPrompt();
    process.exit(1);
  }

  const modeFolder = workMode === "i2i" ? "image-to-image" : "text-to-image";
  const outputFolder = path.join(process.cwd(), "outputs", getDateFolderName(), modeFolder, safeFolderName(ratioLabel));
  fs.mkdirSync(outputFolder, { recursive: true });

  const filename = `ainaiba-generated-${getTimeFileName()}-${safeFolderName(ratioLabel)}-${modeFolder}.png`;
  const fullPath = path.join(outputFolder, filename);

  fs.writeFileSync(fullPath, Buffer.from(imageBase64, "base64"));

  appendHistory({ files, outputPath: fullPath, success: true, errorMessage: "", promptCopyPath });
  saveLastPrompt();

  console.log("");
  console.log("SUCCESS!");
  console.log("Image saved to:");
  console.log(fullPath);
  console.log("");
  console.log("Last prompt saved to:");
  console.log(lastPromptFile);
  console.log("");
  console.log("Full prompt copy saved to:");
  console.log(promptCopyPath);
} catch (error) {
  const msg = error?.message || String(error);
  console.error("");
  console.error("ERROR:");
  console.error(msg);
  try {
    appendHistory({ files: [], outputPath: "", success: false, errorMessage: msg, promptCopyPath: "" });
    saveLastPrompt();
  } catch {}
  process.exit(1);
}
