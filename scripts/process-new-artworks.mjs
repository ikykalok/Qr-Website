import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import QRCode from "qrcode";
import jsQR from "jsqr";

const SOURCE_DIR = process.argv[2] || "E:/QR/New Qr image";
const RAW_OUT_DIR = path.resolve("public/sites/visualcodes/artworks-raw");
const GALLERY_OUT_DIR = path.resolve("public/sites/visualcodes/gallery");
const MANIFEST_PATH = path.resolve("scripts/new-artworks-manifest.json");

const QR_PAYLOAD = "https://www.instagram.com/ikyk.alok?hvrq=aW5xdm51YTF4Yjh3";
const CARD_SIZE = 640;
const RAW_MAX_SIZE = 900;

function getAlignmentPositions(version) {
  if (version <= 1) return [];
  const count = Math.floor(version / 7) + 2;
  const step = Math.floor((version * 8 + count * 3 + 5) / (count * 4 - 4)) * 2;
  const pos = [6];
  for (let p = version * 4 + 10; pos.length < count; p -= step) {
    pos.splice(1, 0, p);
  }
  return pos;
}

function getAlignmentCenters(size) {
  const version = Math.round((size - 17) / 4);
  const pos = getAlignmentPositions(version);
  const centers = [];
  for (const r of pos) {
    for (const c of pos) {
      if (
        (r === 6 && c === 6) ||
        (r === 6 && c === size - 7) ||
        (r === size - 7 && c === 6)
      ) {
        continue;
      }
      centers.push([r, c]);
    }
  }
  return centers;
}

function isFinderRegion(r, c, size) {
  return (r < 8 && c < 8) || (r < 8 && c >= size - 8) || (r >= size - 8 && c < 8);
}

function isAlignmentRegion(r, c, centers) {
  return centers.some(([cr, cc]) => Math.abs(r - cr) <= 2 && Math.abs(c - cc) <= 2);
}

function isFormatRegion(r, c, size) {
  return (r === 8 && (c <= 8 || c >= size - 8)) || (c === 8 && (r <= 8 || r >= size - 8));
}

function isVersionRegion(r, c, size) {
  return (
    size >= 45 &&
    ((r < 6 && c >= size - 11 && c < size - 8) || (c < 6 && r >= size - 11 && r < size - 8))
  );
}

function classifyModule(r, c, size, centers) {
  if (isFinderRegion(r, c, size) || isAlignmentRegion(r, c, centers)) return "skip";
  if (r === 6 || c === 6) return "full";
  if (isFormatRegion(r, c, size) || isVersionRegion(r, c, size)) return "fixed";
  return "dot";
}

function computeSubjectMask(nx, ny) {
  const cx = 0.5;
  const cy = 0.5 + 0.04;
  const rx = 0.58 / 2;
  const ry = 0.74 / 2;
  const dx = Math.abs(nx - cx) / rx;
  const dy = Math.abs(ny - cy) / ry;
  const dist = Math.hypot(dx, dy);
  const inner = 1 - 0.35;
  if (dist <= inner) return 1;
  if (dist >= 1) return 0;
  const t = (1 - dist) / Math.max(0.0001, 1 - inner);
  return t * t * (3 - 2 * t);
}

function fillRectRgba(buf, imgSize, x0, y0, w, h, r, g, b, alpha = 1) {
  if (alpha <= 0) return;
  const ix0 = Math.max(0, Math.floor(x0));
  const iy0 = Math.max(0, Math.floor(y0));
  const ix1 = Math.min(imgSize, Math.ceil(x0 + w));
  const iy1 = Math.min(imgSize, Math.ceil(y0 + h));

  for (let py = iy0; py < iy1; py++) {
    const covY = Math.min(1, py + 1 - y0, y0 + h - py);
    if (covY <= 0) continue;
    for (let px = ix0; px < ix1; px++) {
      const covX = Math.min(1, px + 1 - x0, x0 + w - px);
      if (covX <= 0) continue;
      const a = alpha * Math.min(1, covX * covY);
      const idx = (py * imgSize + px) * 4;
      if (a >= 0.999) {
        buf[idx] = r;
        buf[idx + 1] = g;
        buf[idx + 2] = b;
        buf[idx + 3] = 255;
      } else {
        const inv = 1 - a;
        buf[idx] = Math.round(buf[idx] * inv + r * a);
        buf[idx + 1] = Math.round(buf[idx + 1] * inv + g * a);
        buf[idx + 2] = Math.round(buf[idx + 2] * inv + b * a);
        buf[idx + 3] = 255;
      }
    }
  }
}

function drawFinderPattern(buf, imgSize, x, y, m) {
  fillRectRgba(buf, imgSize, x - m, y - m, 9 * m, 9 * m, 255, 255, 255, 1);
  fillRectRgba(buf, imgSize, x, y, 7 * m, 7 * m, 0, 0, 0, 1);
  fillRectRgba(buf, imgSize, x + m, y + m, 5 * m, 5 * m, 255, 255, 255, 1);
  fillRectRgba(buf, imgSize, x + 2 * m, y + 2 * m, 3 * m, 3 * m, 0, 0, 0, 1);
}

function drawAlignmentPattern(buf, imgSize, x, y, m) {
  fillRectRgba(buf, imgSize, x - 0.35 * m, y - 0.35 * m, 5.7 * m, 5.7 * m, 255, 255, 255, 1);
  fillRectRgba(buf, imgSize, x, y, 5 * m, 5 * m, 0, 0, 0, 1);
  fillRectRgba(buf, imgSize, x + m, y + m, 3 * m, 3 * m, 255, 255, 255, 1);
  fillRectRgba(buf, imgSize, x + 2 * m, y + 2 * m, m, m, 0, 0, 0, 1);
}

function renderStyledQrCard(qr, centers, artRgba, artSpan, artOrigin, scanProtection, dotsOnSubject) {
  const { size, data } = qr.modules;
  const buf = new Uint8ClampedArray(CARD_SIZE * CARD_SIZE * 4);
  buf.fill(255); // Pure white card base

  // Composite square artwork into [artOrigin .. artOrigin + artSpan]
  const ox = Math.round(artOrigin);
  const oy = Math.round(artOrigin);
  for (let ay = 0; ay < artSpan; ay++) {
    const py = oy + ay;
    if (py < 0 || py >= CARD_SIZE) continue;
    for (let ax = 0; ax < artSpan; ax++) {
      const px = ox + ax;
      if (px < 0 || px >= CARD_SIZE) continue;
      const srcIdx = (ay * artSpan + ax) * 4;
      const dstIdx = (py * CARD_SIZE + px) * 4;
      buf[dstIdx] = artRgba[srcIdx];
      buf[dstIdx + 1] = artRgba[srcIdx + 1];
      buf[dstIdx + 2] = artRgba[srcIdx + 2];
      buf[dstIdx + 3] = 255;
    }
  }

  // Sample underlying luma per module
  const modulePx = CARD_SIZE / (size + 8);
  const qrOrigin = 4 * modulePx;
  const lumaGrid = new Float32Array(size * size);

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      let sum = 0;
      let count = 0;
      for (let sy = 0; sy < 6; sy++) {
        const py = Math.min(CARD_SIZE - 1, Math.max(0, Math.floor(qrOrigin + (r + (sy + 0.5) / 6) * modulePx)));
        for (let sx = 0; sx < 6; sx++) {
          const px = Math.min(CARD_SIZE - 1, Math.max(0, Math.floor(qrOrigin + (c + (sx + 0.5) / 6) * modulePx)));
          const idx = (py * CARD_SIZE + px) * 4;
          sum += (0.299 * buf[idx] + 0.587 * buf[idx + 1] + 0.114 * buf[idx + 2]) / 255;
          count++;
        }
      }
      lumaGrid[r * size + c] = count > 0 ? sum / count : 1;
    }
  }

  const bgOp = 1;
  const subjOp = dotsOnSubject / 100;
  const guard = scanProtection / 100;
  const minContrast = guard > 0 ? 0.15 + 0.35 * guard : 0;

  const dotSize = modulePx * 0.38;
  const dotPad = (modulePx - dotSize) / 2;

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const kind = classifyModule(r, c, size, centers);
      if (kind === "skip") continue;

      const x = qrOrigin + c * modulePx;
      const y = qrOrigin + r * modulePx;
      const isDark = data[r * size + c] === 1;
      const col = isDark ? 0 : 255;

      if (kind === "full" || kind === "fixed") {
        fillRectRgba(buf, CARD_SIZE, x, y, modulePx + 0.3, modulePx + 0.3, col, col, col, 1);
      } else {
        const mask = computeSubjectMask((c + 0.5) / size, (r + 0.5) / size);
        let alpha = bgOp + (subjOp - bgOp) * mask;
        const luma = lumaGrid[r * size + c];
        const gap = Math.abs(luma - (isDark ? 0 : 1));
        const alreadyMatches = isDark ? luma < 0.35 : luma > 0.65;
        if (minContrast > 0 && !alreadyMatches && gap > 0.001 && alpha * gap < minContrast) {
          alpha = Math.min(1, Math.max(alpha, minContrast / gap));
        }
        fillRectRgba(buf, CARD_SIZE, x + dotPad, y + dotPad, dotSize, dotSize, col, col, col, alpha);
      }
    }
  }

  // Alignment patterns
  for (const [ar, ac] of centers) {
    drawAlignmentPattern(buf, CARD_SIZE, qrOrigin + (ac - 2) * modulePx, qrOrigin + (ar - 2) * modulePx, modulePx);
  }

  // Finder patterns
  drawFinderPattern(buf, CARD_SIZE, qrOrigin, qrOrigin, modulePx);
  drawFinderPattern(buf, CARD_SIZE, qrOrigin + (size - 7) * modulePx, qrOrigin, modulePx);
  drawFinderPattern(buf, CARD_SIZE, qrOrigin, qrOrigin + (size - 7) * modulePx, modulePx);

  return buf;
}

async function verifyScannable(rgbaBuf) {
  const fullCheck = jsQR(new Uint8ClampedArray(rgbaBuf), CARD_SIZE, CARD_SIZE, {
    inversionAttempts: "dontInvert",
  });
  if (!fullCheck || fullCheck.data !== QR_PAYLOAD) return false;

  const probeSize = 240;
  const { data: probeData } = await sharp(Buffer.from(rgbaBuf), {
    raw: { width: CARD_SIZE, height: CARD_SIZE, channels: 4 },
  })
    .resize(probeSize, probeSize)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const probeCheck = jsQR(new Uint8ClampedArray(probeData), probeSize, probeSize, {
    inversionAttempts: "dontInvert",
  });
  return Boolean(probeCheck && probeCheck.data === QR_PAYLOAD);
}

function deriveTitle(filename, id) {
  const base = path.parse(filename).name.trim();
  const normalized = base.replace(/[_]+/g, " ").replace(/\s+/g, " ").trim();

  const isGenericOrHash =
    /^\d+$/.test(normalized) ||
    /^[0-9a-f]{16,}(~\d+)?$/i.test(normalized) ||
    /^(download(\s*\(\d+\))?|image|picture|mobile wallpaper|this item is unavailable.*|[^\p{L}\p{N}]+)$/iu.test(
      normalized
    ) ||
    /unsplash$/i.test(normalized);

  if (isGenericOrHash) {
    return `Artwork ${id}`;
  }

  // Clean decorative prefixes/suffixes from store/artist filenames
  let cleaned = normalized
    .replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, "")
    .replace(/['"“”]/g, "")
    .replace(/\s*poster,\s*picture,\s*metal print.*$/i, "")
    .replace(/\s*oracle decks of.*$/i, "")
    .replace(/^luca ponsato\s*•\s*digital artist\s*&\s*poet\s*/i, "")
    .replace(/\s*-\s*etsy$/i, "")
    .replace(/\s*без названия$/i, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned || cleaned.length < 3) {
    return `Artwork ${id}`;
  }

  if (cleaned.length > 56) {
    cleaned = cleaned.slice(0, 53).trimEnd() + "...";
  }

  return cleaned.replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
}

async function main() {
  if (!fs.existsSync(SOURCE_DIR)) {
    throw new Error(`Source directory not found: ${SOURCE_DIR}`);
  }

  fs.mkdirSync(RAW_OUT_DIR, { recursive: true });
  fs.mkdirSync(GALLERY_OUT_DIR, { recursive: true });

  const files = fs
    .readdirSync(SOURCE_DIR)
    .filter((name) => !name.startsWith(".") && name.toLowerCase() !== "thumbs.db")
    .filter((name) => /\.(png|jpe?g|webp|avif)$/i.test(name))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true, sensitivity: "base" }));

  console.log(`Found ${files.length} images in ${SOURCE_DIR}`);
  if (files.length !== 174) {
    throw new Error(`Expected 174 images, found ${files.length}`);
  }

  const qr = QRCode.create(QR_PAYLOAD, { errorCorrectionLevel: "H" });
  const qrSize = qr.modules.size;
  const centers = getAlignmentCenters(qrSize);
  const modulePx = CARD_SIZE / (qrSize + 8);
  const artOrigin = 4 * modulePx;
  const artSpan = Math.round(qrSize * modulePx);

  console.log(`QR matrix: ${qrSize}x${qrSize}, modulePx=${modulePx.toFixed(2)}, artSpan=${artSpan}`);

  const manifest = [];
  let bumpedCount = 0;

  for (let i = 0; i < files.length; i++) {
    const seq = String(i + 1).padStart(3, "0");
    const id = 49 + i;
    const filename = files[i];
    const srcPath = path.join(SOURCE_DIR, filename);

    const rawFilename = `new-${seq}.webp`;
    const galleryFilename = `new-qr-${seq}.webp`;
    const rawOutPath = path.join(RAW_OUT_DIR, rawFilename);
    const galleryOutPath = path.join(GALLERY_OUT_DIR, galleryFilename);

    // A. Save clean raw square WebP (up to 900x900)
    await sharp(srcPath)
      .rotate()
      .resize(RAW_MAX_SIZE, RAW_MAX_SIZE, {
        fit: "cover",
        position: "centre",
        withoutEnlargement: true,
      })
      .webp({ quality: 87, effort: 4 })
      .toFile(rawOutPath);

    // B. Prepare artwork RGBA buffer at artSpan x artSpan for styled QR card
    const { data: artRgba } = await sharp(rawOutPath)
      .resize(artSpan, artSpan, { fit: "cover", position: "centre" })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    // Render styled QR card and auto-tune contrast until jsQR scans cleanly at 640px & 240px
    const attempts = [
      { scanProtection: 55, dotsOnSubject: 38 },
      { scanProtection: 70, dotsOnSubject: 42 },
      { scanProtection: 85, dotsOnSubject: 50 },
      { scanProtection: 100, dotsOnSubject: 65 },
      { scanProtection: 100, dotsOnSubject: 85 },
      { scanProtection: 100, dotsOnSubject: 100 },
    ];

    let finalRgba = null;
    let passed = false;

    for (let aIdx = 0; aIdx < attempts.length; aIdx++) {
      const { scanProtection, dotsOnSubject } = attempts[aIdx];
      const candidate = renderStyledQrCard(
        qr,
        centers,
        artRgba,
        artSpan,
        artOrigin,
        scanProtection,
        dotsOnSubject
      );
      if (await verifyScannable(candidate)) {
        finalRgba = candidate;
        passed = true;
        if (aIdx > 0) bumpedCount++;
        break;
      }
      finalRgba = candidate;
    }

    if (!passed) {
      throw new Error(`Scannability verification failed for ${filename} (${galleryFilename})`);
    }

    await sharp(Buffer.from(finalRgba), {
      raw: { width: CARD_SIZE, height: CARD_SIZE, channels: 4 },
    })
      .webp({ quality: 83, effort: 4 })
      .toFile(galleryOutPath);

    manifest.push({
      id,
      title: deriveTitle(filename, id),
      imageSrc: `/sites/visualcodes/gallery/${galleryFilename}`,
      rawImageSrc: `/sites/visualcodes/artworks-raw/${rawFilename}`,
      sourceFile: filename,
    });

    if ((i + 1) % 25 === 0 || i === files.length - 1) {
      console.log(`Processed ${i + 1}/${files.length} artworks...`);
    }
  }

  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2));
  console.log(`Done! Generated 174 raw + 174 styled QR cards (${bumpedCount} auto-tuned for scan contrast).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
