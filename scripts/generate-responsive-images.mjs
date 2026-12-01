import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const root = process.cwd();
const sourceRoot = path.join(root, "images", "shopify");
const outputRoot = path.join(root, "images", "responsive");
const widths = [360, 640, 960];
const files = (await fs.readdir(sourceRoot, { withFileTypes: true }))
  .filter(entry => entry.isFile() && /\.(png|jpe?g|webp)$/i.test(entry.name));
let created = 0, before = 0, after = 0;
for (const entry of files) {
  const source = path.join(sourceRoot, entry.name);
  const input = await fs.readFile(source);
  const metadata = await sharp(input, { failOn: "error" }).metadata();
  if (!metadata.width || !metadata.height) continue;
  for (const width of widths) {
    const output = path.join(outputRoot, entry.name.replace(/\.[^.]+$/, "") + "-" + width + ".webp");
    const result = await sharp(input, { failOn: "error" })
      .keepMetadata()
      .resize({ width, withoutEnlargement: true, fit: "inside" })
      .webp({ quality: 94, effort: 5, alphaQuality: 100, smartSubsample: true })
      .toBuffer();
    await fs.mkdir(outputRoot, { recursive: true });
    await fs.writeFile(output, result);
    created++;
    before += input.length;
    after += result.length;
  }
}
console.log(JSON.stringify({
  sourceImages: files.length,
  responsiveFilesCreated: created,
  widths: widths,
  format: "WebP",
  quality: 94,
  alphaQuality: 100,
  originalFilesChanged: false,
  originalImagePathsPreserved: true,
  generatedBytes: after
}, null, 2));
