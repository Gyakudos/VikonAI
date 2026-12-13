import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const root = process.cwd();
const svg = await readFile(path.join(root, "src", "app", "icon.svg"));
const outDir = path.join(root, "assets");
await mkdir(outDir, { recursive: true });

const sizes = [512, 256, 128, 64, 48, 32, 16];
const pngs = new Map();

for (const size of sizes) {
  const buffer = await sharp(svg, { density: 384 })
    .resize(size, size, { fit: "contain" })
    .png()
    .toBuffer();
  pngs.set(size, buffer);
}

await writeFile(path.join(outDir, "icon.png"), pngs.get(512));

const large = await sharp(svg, { density: 384 })
  .resize(1024, 1024, { fit: "contain" })
  .png()
  .toBuffer();
await writeFile(path.join(outDir, "icon.png"), large);

// Windows ICO container holding PNG payloads (supported since Vista).
const entries = sizes.map((size) => ({ size, data: pngs.get(size) }));
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0); // reserved
header.writeUInt16LE(1, 2); // type: icon
header.writeUInt16LE(entries.length, 4); // image count

let offset = 6 + entries.length * 16;
const directory = [];

for (const { size, data } of entries) {
  const entry = Buffer.alloc(16);
  entry.writeUInt8(size >= 256 ? 0 : size, 0); // width
  entry.writeUInt8(size >= 256 ? 0 : size, 1); // height
  entry.writeUInt8(0, 2); // palette
  entry.writeUInt8(0, 3); // reserved
  entry.writeUInt16LE(1, 4); // color planes
  entry.writeUInt16LE(32, 6); // bits per pixel
  entry.writeUInt32LE(data.length, 8);
  entry.writeUInt32LE(offset, 12);
  offset += data.length;
  directory.push(entry);
}

const ico = Buffer.concat([
  header,
  ...directory,
  ...entries.map((entry) => entry.data),
]);
await writeFile(path.join(outDir, "icon.ico"), ico);

console.log(
  `Wrote assets/icon.png (1024px) and assets/icon.ico (${sizes.join(", ")}).`,
);
