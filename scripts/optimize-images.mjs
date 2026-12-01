import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const root = process.cwd();
const imageRoot = path.join(root, "images");
const supported = new Set([".jpg", ".jpeg", ".png", ".webp"]);
const ignored = new Set([".git", "node_modules", "dist"]);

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
  const ext = path.extname(file).toLowerCase();

  // JPEGs are left byte-for-byte unchanged: re-encoding them would be lossy.
  if (ext === ".jpg" || ext === ".jpeg") {
    after += original.length;
    skipped++;
    continue;
  }

  // Preserve the decoded pixels, embedded colour profile and metadata.
  // No rotation, resizing, colour conversion or lossy quantization is applied.
  const pipeline = sharp(original, { failOn: "error" }).keepMetadata();
  const result = ext === ".webp"
    ? await pipeline.webp({ lossless: true, effort: 6 }).toBuffer()
    : await pipeline.png({ compressionLevel: 9, adaptiveFiltering: true, palette: false }).toBuffer();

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
  filesUnchanged: skipped,
  totalBeforeMB: Number((before / 1024 / 1024).toFixed(2)),
  totalAfterMB: Number((after / 1024 / 1024).toFixed(2)),
  totalSavedMB: Number(((before - after) / 1024 / 1024).toFixed(2)),
  imagePathsAndExtensionsPreserved: true,
  jpegPolicy: "unchanged byte-for-byte",
  pngPolicy: "lossless pixel-preserving compression",
  webpPolicy: "lossless pixel-preserving recompression",
  metadata: "preserved; no EXIF rotation or resizing",
  report
}, null, 2));
