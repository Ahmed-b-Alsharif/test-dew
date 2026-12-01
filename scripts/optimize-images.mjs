import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const root = process.cwd();
const imageRoot = path.join(root, "images");
const supported = new Set([".jpg", ".jpeg", ".png", ".webp"]);
const ignored = new Set([".git", "node_modules", "dist"]);
const MAX_EDGE = 2200;

async function walk(dir) {
  const out = [];
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    if (ignored.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await walk(full));
    else if (supported.has(path.extname(entry.name).toLowerCase())) out.push(full);
  }
  return out;
}

const files = await walk(imageRoot);
let before = 0;
let after = 0;
let optimized = 0;
let skipped = 0;
const report = [];

for (const file of files) {
  const original = await fs.readFile(file);
  before += original.length;
  const metadata = await sharp(original, { failOn: "error" }).metadata();
  let pipeline = sharp(original, { failOn: "error" }).rotate();
  if ((metadata.width || 0) > MAX_EDGE || (metadata.height || 0) > MAX_EDGE) {
    pipeline = pipeline.resize({
      width: MAX_EDGE,
      height: MAX_EDGE,
      fit: "inside",
      withoutEnlargement: true
    });
  }

  const ext = path.extname(file).toLowerCase();
  let result;
  if (ext === ".jpg" || ext === ".jpeg") {
    result = await pipeline.jpeg({ quality: 88, mozjpeg: true, progressive: true }).toBuffer();
  } else if (ext === ".webp") {
    result = await pipeline.webp({ quality: 88, effort: 5 }).toBuffer();
  } else {
    // Keep PNG lossless; never quantize product colors or transparency.
    result = await pipeline.png({ compressionLevel: 9, adaptiveFiltering: true, palette: false }).toBuffer();
  }

  if (result.length < original.length) {
    await fs.writeFile(file, result);
    after += result.length;
    optimized++;
    report.push({
      file: path.relative(root, file),
      beforeKB: Math.round(original.length / 1024),
      afterKB: Math.round(result.length / 1024),
      savedPercent: Math.round((1 - result.length / original.length) * 100)
    });
  } else {
    after += original.length;
    skipped++;
  }
}

console.log(JSON.stringify({
  imageFilesScanned: files.length,
  filesReduced: optimized,
  filesUnchangedBecauseAlreadySmaller: skipped,
  totalBeforeMB: Number((before / 1024 / 1024).toFixed(2)),
  totalAfterMB: Number((after / 1024 / 1024).toFixed(2)),
  totalSavedMB: Number(((before - after) / 1024 / 1024).toFixed(2)),
  imagePathsAndExtensionsPreserved: true,
  pngCompression: "lossless",
  report
}, null, 2));
