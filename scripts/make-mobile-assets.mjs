import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const root = process.cwd();
const assets = path.join(root, "assets");
const mobile = path.join(root, "mobile", "www");
const iconFile = path.join(assets, "icon.png");
const svg = await readFile(path.join(root, "src", "app", "icon.svg"));

await mkdir(assets, { recursive: true });
await mkdir(mobile, { recursive: true });

// Capacitor Assets expects a 1024px square icon.
const icon = await sharp(svg, { density: 512 })
  .resize(1024, 1024, { fit: "contain" })
  .png()
  .toBuffer();
await writeFile(iconFile, icon);

// The shell page shows the same icon before the WebView connects.
await copyFile(iconFile, path.join(mobile, "icon.png"));

const splashIcon = await sharp(svg, { density: 512 })
  .resize(512, 512, { fit: "contain" })
  .png()
  .toBuffer();

const splash = await sharp({
  create: {
    width: 2732,
    height: 2732,
    channels: 4,
    background: { r: 5, g: 5, b: 8, alpha: 1 },
  },
})
  .composite([{ input: splashIcon, gravity: "center" }])
  .png()
  .toBuffer();

await writeFile(path.join(assets, "splash.png"), splash);
await writeFile(path.join(assets, "splash-dark.png"), splash);

console.log("Wrote assets/icon.png, assets/splash.png and mobile/www/icon.png.");
