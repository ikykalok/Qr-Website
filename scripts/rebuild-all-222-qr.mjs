import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import QRCode from "qrcode";
import jsQR from "jsqr";

const TARGET_URL = "https://www.instagram.com/ikyk.alok?hvrq=aW5xdm51YTF4Yjh3";
const GALLERY_DIR = path.resolve("public/sites/visualcodes/gallery");
const RAW_DIR = path.resolve("public/sites/visualcodes/artworks-raw");
const THUMB_DIR = path.resolve("public/sites/visualcodes/thumbs");
const ARTWORKS_TS_PATH = path.resolve("src/data/visualcodes/artworks.ts");
const CONTACT_DIR =
  process.argv[2] ||
  "C:/Users/Harsh/.gemini/antigravity/brain/905eec49-a377-4d3f-890b-e0c857d81689/scratch/contact-sheets";

const CARD_SIZE = 640;
const RAW_SIZE = 900;
const THUMB_SIZE = 280;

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

function isDarkPixel(data, w, x, y) {
  const idx = (y * w + x) * 4;
  return data[idx] < 75 && data[idx + 1] < 75 && data[idx + 2] < 75;
}

function blendFourSamples(src, w, px, py, sxL, sxR, syT, syB) {
  const wL = 1 / (Math.abs(px - sxL) + 1);
  const wR = 1 / (Math.abs(sxR - px) + 1);
  const wT = 1 / (Math.abs(py - syT) + 1);
  const wB = 1 / (Math.abs(syB - py) + 1);
  const wSum = wL + wR + wT + wB;

  const iL = (py * w + sxL) * 4;
  const iR = (py * w + sxR) * 4;
  const iT = (syT * w + px) * 4;
  const iB = (syB * w + px) * 4;

  return [
    Math.round((src[iL] * wL + src[iR] * wR + src[iT] * wT + src[iB] * wB) / wSum),
    Math.round((src[iL + 1] * wL + src[iR + 1] * wR + src[iT + 1] * wT + src[iB + 1] * wB) / wSum),
    Math.round((src[iL + 2] * wL + src[iR + 2] * wR + src[iT + 2] * wT + src[iB + 2] * wB) / wSum),
  ];
}

function fillBoxFromBorder(data, w, x0, y0, x1, y1) {
  const hasLeft = x0 > 0;
  const hasRight = x1 < w - 1;
  const hasTop = y0 > 0;
  const hasBottom = y1 < w - 1;
  const refL = Math.max(0, x0 - 2);
  const refR = Math.min(w - 1, x1 + 2);
  const refT = Math.max(0, y0 - 2);
  const refB = Math.min(w - 1, y1 + 2);

  for (let py = y0; py <= y1; py++) {
    for (let px = x0; px <= x1; px++) {
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      let wSum = 0;

      if (hasLeft) {
        const wt = 1 / (px - refL + 1);
        const idx = (py * w + refL) * 4;
        rSum += data[idx] * wt;
        gSum += data[idx + 1] * wt;
        bSum += data[idx + 2] * wt;
        wSum += wt;
      }
      if (hasRight) {
        const wt = 1 / (refR - px + 1);
        const idx = (py * w + refR) * 4;
        rSum += data[idx] * wt;
        gSum += data[idx + 1] * wt;
        bSum += data[idx + 2] * wt;
        wSum += wt;
      }
      if (hasTop) {
        const wt = 1 / (py - refT + 1);
        const idx = (refT * w + px) * 4;
        rSum += data[idx] * wt;
        gSum += data[idx + 1] * wt;
        bSum += data[idx + 2] * wt;
        wSum += wt;
      }
      if (hasBottom) {
        const wt = 1 / (refB - py + 1);
        const idx = (refB * w + px) * 4;
        rSum += data[idx] * wt;
        gSum += data[idx + 1] * wt;
        bSum += data[idx + 2] * wt;
        wSum += wt;
      }

      if (wSum > 0) {
        const outIdx = (py * w + px) * 4;
        data[outIdx] = Math.round(rSum / wSum);
        data[outIdx + 1] = Math.round(gSum / wSum);
        data[outIdx + 2] = Math.round(bSum / wSum);
        data[outIdx + 3] = 255;
      }
    }
  }

  const copy = new Uint8ClampedArray(data);
  for (let pass = 0; pass < 4; pass++) {
    copy.set(data);
    for (let py = y0; py <= y1; py++) {
      for (let px = x0; px <= x1; px++) {
        let rAcc = 0;
        let gAcc = 0;
        let bAcc = 0;
        let count = 0;
        for (let dy = -2; dy <= 2; dy++) {
          const ny = py + dy;
          if (ny < 0 || ny >= w) continue;
          for (let dx = -2; dx <= 2; dx++) {
            const nx = px + dx;
            if (nx < 0 || nx >= w) continue;
            const nIdx = (ny * w + nx) * 4;
            rAcc += copy[nIdx];
            gAcc += copy[nIdx + 1];
            bAcc += copy[nIdx + 2];
            count++;
          }
        }
        const outIdx = (py * w + px) * 4;
        data[outIdx] = Math.round(rAcc / count);
        data[outIdx + 1] = Math.round(gAcc / count);
        data[outIdx + 2] = Math.round(bAcc / count);
      }
    }
  }
}

async function extractCleanOriginalArtwork(cardPath, outRawPath) {
  const { data: srcPx, info } = await sharp(cardPath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;

  const minRun = Math.max(20, Math.floor(w * 0.08));
  let topY = -1;
  let leftX = -1;
  let rightX = -1;
  let bottomY = -1;

  for (let y = 0; y < Math.floor(h * 0.28) && topY === -1; y++) {
    let run = 0;
    for (let x = 0; x < Math.floor(w * 0.45); x++) {
      run = isDarkPixel(srcPx, w, x, y) ? run + 1 : 0;
      if (run >= minRun) {
        topY = y;
        break;
      }
    }
  }
  for (let x = 0; x < Math.floor(w * 0.28) && leftX === -1; x++) {
    let run = 0;
    for (let y = 0; y < Math.floor(h * 0.45); y++) {
      run = isDarkPixel(srcPx, w, x, y) ? run + 1 : 0;
      if (run >= minRun) {
        leftX = x;
        break;
      }
    }
  }
  for (let x = w - 1; x >= Math.floor(w * 0.72) && rightX === -1; x--) {
    let run = 0;
    for (let y = 0; y < Math.floor(h * 0.45); y++) {
      run = isDarkPixel(srcPx, w, x, y) ? run + 1 : 0;
      if (run >= minRun) {
        rightX = x;
        break;
      }
    }
  }
  for (let y = h - 1; y >= Math.floor(h * 0.72) && bottomY === -1; y--) {
    let run = 0;
    for (let x = 0; x < Math.floor(w * 0.45); x++) {
      run = isDarkPixel(srcPx, w, x, y) ? run + 1 : 0;
      if (run >= minRun) {
        bottomY = y;
        break;
      }
    }
  }

  let finderW = 0;
  const probeY = Math.min(h - 1, topY + 3);
  for (let x = leftX; x < Math.floor(w * 0.45); x++) {
    if (isDarkPixel(srcPx, w, x, probeY)) finderW++;
    else if (finderW > 10) break;
  }

  const mEst = Math.max(4, finderW / 7);
  const cropW = rightX - leftX + 1;
  const cropH = bottomY - topY + 1;
  const rawN = (cropW + cropH) / 2 / mEst;
  const N = Math.max(21, Math.min(49, 17 + 4 * Math.round((rawN - 17) / 4)));

  const OUT = 660;
  const { data: croppedBuf } = await sharp(cardPath)
    .extract({ left: leftX, top: topY, width: cropW, height: cropH })
    .resize(OUT, OUT, { fit: "fill" })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const data = new Uint8ClampedArray(croppedBuf);
  const orig = new Uint8ClampedArray(data);
  const m = OUT / N;
  const centers = getAlignmentCenters(N);

  // Pass 1: data dots
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      if (isFinderRegion(r, c, N) || isAlignmentRegion(r, c, centers)) continue;
      if (r === 6 || c === 6 || isFormatRegion(r, c, N) || isVersionRegion(r, c, N)) continue;

      const cx = (c + 0.5) * m;
      const cy = (r + 0.5) * m;
      const halfDot = 0.27 * m;
      const sampleOff = 0.43 * m;

      const sxL = Math.max(0, Math.min(OUT - 1, Math.round(cx - sampleOff)));
      const sxR = Math.max(0, Math.min(OUT - 1, Math.round(cx + sampleOff)));
      const syT = Math.max(0, Math.min(OUT - 1, Math.round(cy - sampleOff)));
      const syB = Math.max(0, Math.min(OUT - 1, Math.round(cy + sampleOff)));

      const xStart = Math.max(0, Math.floor(cx - halfDot));
      const xEnd = Math.min(OUT - 1, Math.ceil(cx + halfDot));
      const yStart = Math.max(0, Math.floor(cy - halfDot));
      const yEnd = Math.min(OUT - 1, Math.ceil(cy + halfDot));

      for (let py = yStart; py <= yEnd; py++) {
        for (let px = xStart; px <= xEnd; px++) {
          const [mr, mg, mb] = blendFourSamples(orig, OUT, px, py, sxL, sxR, syT, syB);
          const idx = (py * OUT + px) * 4;
          data[idx] = mr;
          data[idx + 1] = mg;
          data[idx + 2] = mb;
        }
      }
    }
  }

  // Pass 2: timing bars + format strips (spanning cleanly into corner separators)
  const dotClean = new Uint8ClampedArray(data);
  const yAbove = Math.max(0, Math.round(5.65 * m));
  const yBelow = Math.min(OUT - 1, Math.round(7.35 * m));
  const hy0 = Math.max(0, Math.floor(5.88 * m));
  const hy1 = Math.min(OUT - 1, Math.ceil(7.12 * m));
  const hx0 = Math.floor(7.8 * m);
  const hx1 = Math.ceil((N - 7.8) * m);
  for (let py = hy0; py <= hy1; py++) {
    const t = (py - yAbove) / Math.max(1, yBelow - yAbove);
    for (let px = hx0; px <= hx1; px++) {
      const iT = (yAbove * OUT + px) * 4;
      const iB = (yBelow * OUT + px) * 4;
      const idx = (py * OUT + px) * 4;
      data[idx] = Math.round(dotClean[iT] * (1 - t) + dotClean[iB] * t);
      data[idx + 1] = Math.round(dotClean[iT + 1] * (1 - t) + dotClean[iB + 1] * t);
      data[idx + 2] = Math.round(dotClean[iT + 2] * (1 - t) + dotClean[iB + 2] * t);
    }
  }

  const xLeft = Math.max(0, Math.round(5.65 * m));
  const xRight = Math.min(OUT - 1, Math.round(7.35 * m));
  const vx0 = Math.max(0, Math.floor(5.88 * m));
  const vx1 = Math.min(OUT - 1, Math.ceil(7.12 * m));
  const vy0 = Math.floor(7.8 * m);
  const vy1 = Math.ceil((N - 7.8) * m);
  for (let py = vy0; py <= vy1; py++) {
    for (let px = vx0; px <= vx1; px++) {
      const t = (px - xLeft) / Math.max(1, xRight - xLeft);
      const iL = (py * OUT + xLeft) * 4;
      const iR = (py * OUT + xRight) * 4;
      const idx = (py * OUT + px) * 4;
      data[idx] = Math.round(dotClean[iL] * (1 - t) + dotClean[iR] * t);
      data[idx + 1] = Math.round(dotClean[iL + 1] * (1 - t) + dotClean[iR + 1] * t);
      data[idx + 2] = Math.round(dotClean[iL + 2] * (1 - t) + dotClean[iR + 2] * t);
    }
  }

  // Format strips + separator edges
  const afterTiming = new Uint8ClampedArray(data);
  const fmtRefY = Math.min(OUT - 1, Math.round(9.35 * m));
  const fmtY0 = Math.max(0, Math.floor(6.95 * m));
  const fmtY1 = Math.min(OUT - 1, Math.ceil(9.1 * m));
  for (let py = fmtY0; py <= fmtY1; py++) {
    for (let px = 0; px < OUT; px++) {
      if (px <= Math.ceil(9.1 * m) || px >= Math.floor((N - 8.1) * m)) {
        const srcIdx = (fmtRefY * OUT + px) * 4;
        const idx = (py * OUT + px) * 4;
        data[idx] = afterTiming[srcIdx];
        data[idx + 1] = afterTiming[srcIdx + 1];
        data[idx + 2] = afterTiming[srcIdx + 2];
      }
    }
  }
  const fmtRefX = Math.min(OUT - 1, Math.round(9.35 * m));
  const fmtX0 = Math.max(0, Math.floor(6.95 * m));
  const fmtX1 = Math.min(OUT - 1, Math.ceil(9.1 * m));
  for (let py = 0; py < OUT; py++) {
    if (py <= Math.ceil(9.1 * m) || py >= Math.floor((N - 8.1) * m)) {
      const srcIdx = (py * OUT + fmtRefX) * 4;
      for (let px = fmtX0; px <= fmtX1; px++) {
        const idx = (py * OUT + px) * 4;
        data[idx] = afterTiming[srcIdx];
        data[idx + 1] = afterTiming[srcIdx + 1];
        data[idx + 2] = afterTiming[srcIdx + 2];
      }
    }
  }

  // Pass 3: finders & alignment boxes
  const fEnd = Math.min(OUT - 1, Math.ceil(8.25 * m));
  const fStartR = Math.max(0, Math.floor((N - 8.25) * m));
  fillBoxFromBorder(data, OUT, 0, 0, fEnd, fEnd);
  fillBoxFromBorder(data, OUT, fStartR, 0, OUT - 1, fEnd);
  fillBoxFromBorder(data, OUT, 0, fStartR, fEnd, OUT - 1);

  for (const [ar, ac] of centers) {
    const ax0 = Math.max(0, Math.floor((ac - 2.4) * m));
    const ay0 = Math.max(0, Math.floor((ar - 2.4) * m));
    const ax1 = Math.min(OUT - 1, Math.ceil((ac + 3.4) * m));
    const ay1 = Math.min(OUT - 1, Math.ceil((ar + 3.4) * m));
    fillBoxFromBorder(data, OUT, ax0, ay0, ax1, ay1);
  }

  await sharp(Buffer.from(data), { raw: { width: OUT, height: OUT, channels: 4 } })
    .resize(RAW_SIZE, RAW_SIZE, { kernel: sharp.kernel.lanczos3 })
    .webp({ quality: 87, effort: 4 })
    .toFile(outRawPath);
}

function computeSubjectMask(nx, ny) {
  const cx = 0.5;
  const cy = 0.54;
  const rx = 0.29;
  const ry = 0.37;
  const dx = Math.abs(nx - cx) / rx;
  const dy = Math.abs(ny - cy) / ry;
  const dist = Math.hypot(dx, dy);
  const inner = 0.65;
  if (dist <= inner) return 1;
  if (dist >= 1) return 0;
  const t = (1 - dist) / (1 - inner);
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
  buf.fill(255);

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

  const modulePx = CARD_SIZE / (size + 8);
  const qrOrigin = 4 * modulePx;
  const lumaGrid = new Float32Array(size * size);

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      let sum = 0;
      let count = 0;
      for (let sy = 0; sy < 6; sy++) {
        const py = Math.min(
          CARD_SIZE - 1,
          Math.max(0, Math.floor(qrOrigin + (r + (sy + 0.5) / 6) * modulePx))
        );
        for (let sx = 0; sx < 6; sx++) {
          const px = Math.min(
            CARD_SIZE - 1,
            Math.max(0, Math.floor(qrOrigin + (c + (sx + 0.5) / 6) * modulePx))
          );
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
  const minContrast = guard > 0 ? 0.18 + 0.38 * guard : 0;

  const dotSize = modulePx * 0.42;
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
        fillRectRgba(
          buf,
          CARD_SIZE,
          x + dotPad,
          y + dotPad,
          dotSize,
          dotSize,
          col,
          col,
          col,
          alpha
        );
      }
    }
  }

  for (const [ar, ac] of centers) {
    drawAlignmentPattern(
      buf,
      CARD_SIZE,
      qrOrigin + (ac - 2) * modulePx,
      qrOrigin + (ar - 2) * modulePx,
      modulePx
    );
  }

  drawFinderPattern(buf, CARD_SIZE, qrOrigin, qrOrigin, modulePx);
  drawFinderPattern(buf, CARD_SIZE, qrOrigin + (size - 7) * modulePx, qrOrigin, modulePx);
  drawFinderPattern(buf, CARD_SIZE, qrOrigin, qrOrigin + (size - 7) * modulePx, modulePx);

  return buf;
}

async function verifyWebpScannable(webpPath) {
  const { data: fullPx } = await sharp(webpPath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const fullCheck = jsQR(new Uint8ClampedArray(fullPx), CARD_SIZE, CARD_SIZE, {
    inversionAttempts: "dontInvert",
  });
  if (!fullCheck || fullCheck.data !== TARGET_URL) return false;

  const probeSize = 300;
  const { data: probePx } = await sharp(webpPath)
    .resize(probeSize, probeSize)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const probeCheck = jsQR(new Uint8ClampedArray(probePx), probeSize, probeSize, {
    inversionAttempts: "dontInvert",
  });
  return Boolean(probeCheck && probeCheck.data === TARGET_URL);
}

function parseArtworksFromTs(src) {
  const entries = [];
  const blockRe = /\{\s*id:\s*(\d+),\s*title:\s*("[^"]*"|'[^']*'),\s*imageSrc:\s*"([^"]+)"(?:\s*,\s*rawImageSrc:\s*"([^"]+)")?,?\s*\}/g;
  let m;
  while ((m = blockRe.exec(src)) !== null) {
    entries.push({
      id: Number(m[1]),
      title: JSON.parse(m[2]),
      imageSrc: m[3],
      rawImageSrc: m[4] || null,
    });
  }
  return entries;
}

async function buildContactSheets(items) {
  fs.mkdirSync(CONTACT_DIR, { recursive: true });
  const perSheet = 25;
  const cols = 5;
  const tile = 260;
  const pad = 16;
  const labelH = 34;
  const cellW = tile + pad;
  const cellH = tile + labelH + pad;
  const sheetW = cols * cellW + pad;

  const totalSheets = Math.ceil(items.length / perSheet);
  for (let s = 0; s < totalSheets; s++) {
    const slice = items.slice(s * perSheet, (s + 1) * perSheet);
    const rows = Math.ceil(slice.length / cols);
    const sheetH = rows * cellH + pad;

    const composites = [];
    for (let idx = 0; idx < slice.length; idx++) {
      const item = slice[idx];
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      const x = pad + c * cellW;
      const y = pad + r * cellH;
      const rawPath = path.resolve("public", item.rawImageSrc.replace(/^\//, ""));
      const tileBuf = await sharp(rawPath).resize(tile, tile).png().toBuffer();
      const labelSvg = Buffer.from(
        `<svg width="${tile}" height="${labelH}"><rect width="${tile}" height="${labelH}" fill="#141416"/><text x="8" y="23" fill="#ffffff" font-family="Arial, sans-serif" font-size="18" font-weight="bold">#${item.id}</text></svg>`
      );
      composites.push({ input: tileBuf, left: x, top: y });
      composites.push({ input: labelSvg, left: x, top: y + tile });
    }

    const outSheet = path.join(CONTACT_DIR, `sheet-${String(s + 1).padStart(2, "0")}.png`);
    await sharp({
      create: {
        width: sheetW,
        height: sheetH,
        channels: 4,
        background: { r: 224, g: 221, b: 235, alpha: 1 },
      },
    })
      .composite(composites)
      .png()
      .toFile(outSheet);
  }
  console.log(`Generated ${totalSheets} contact sheets in ${CONTACT_DIR}`);
}

async function main() {
  fs.mkdirSync(RAW_DIR, { recursive: true });
  fs.mkdirSync(THUMB_DIR, { recursive: true });

  const tsContent = fs.readFileSync(ARTWORKS_TS_PATH, "utf8");
  const items = parseArtworksFromTs(tsContent);
  console.log(`Loaded ${items.length} entries from artworks.ts`);
  if (items.length !== 222) {
    throw new Error(`Expected 222 entries in artworks.ts, found ${items.length}`);
  }

  // Step 1: Extract clean raw artworks for original IDs 1..48
  for (const item of items) {
    if (item.id <= 48) {
      const cardPath = path.resolve("public", item.imageSrc.replace(/^\//, ""));
      const rawName = `orig-${String(item.id).padStart(3, "0")}.webp`;
      const rawOutPath = path.join(RAW_DIR, rawName);
      await extractCleanOriginalArtwork(cardPath, rawOutPath);
      item.rawImageSrc = `/sites/visualcodes/artworks-raw/${rawName}`;
    }
  }
  console.log("Extracted 48 clean original raw artworks (orig-001.webp .. orig-048.webp).");

  // Step 2: Generate ALL 222 styled QR cards with exact TARGET_URL & verify 222/222 via jsQR
  const qr = QRCode.create(TARGET_URL, { errorCorrectionLevel: "H" });
  const qrSize = qr.modules.size;
  const centers = getAlignmentCenters(qrSize);
  const modulePx = CARD_SIZE / (qrSize + 8);
  const artOrigin = 4 * modulePx;
  const artSpan = Math.round(qrSize * modulePx);
  console.log(`Generating 222 cards for ${TARGET_URL} (EC=H, ${qrSize}x${qrSize}, artSpan=${artSpan})`);

  const attempts = [
    { scanProtection: 55, dotsOnSubject: 42 },
    { scanProtection: 70, dotsOnSubject: 48 },
    { scanProtection: 85, dotsOnSubject: 58 },
    { scanProtection: 100, dotsOnSubject: 72 },
    { scanProtection: 100, dotsOnSubject: 90 },
    { scanProtection: 100, dotsOnSubject: 100 },
  ];

  let verifiedCount = 0;
  let tunedCount = 0;

  for (const item of items) {
    const rawPath = path.resolve("public", item.rawImageSrc.replace(/^\//, ""));
    const galleryOutPath = path.resolve("public", item.imageSrc.replace(/^\//, ""));
    const thumbFilename = `thumb-${String(item.id).padStart(3, "0")}.webp`;
    const thumbOutPath = path.join(THUMB_DIR, thumbFilename);

    const { data: artRgba } = await sharp(rawPath)
      .resize(artSpan, artSpan, { fit: "cover", position: "centre" })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    let ok = false;
    for (let aIdx = 0; aIdx < attempts.length; aIdx++) {
      const { scanProtection, dotsOnSubject } = attempts[aIdx];
      const rgba = renderStyledQrCard(
        qr,
        centers,
        artRgba,
        artSpan,
        artOrigin,
        scanProtection,
        dotsOnSubject
      );

      await sharp(Buffer.from(rgba), {
        raw: { width: CARD_SIZE, height: CARD_SIZE, channels: 4 },
      })
        .webp({ quality: 84, effort: 4 })
        .toFile(galleryOutPath);

      if (await verifyWebpScannable(galleryOutPath)) {
        ok = true;
        if (aIdx > 0) tunedCount++;
        break;
      }
    }

    if (!ok) {
      throw new Error(`Scannability gate failed for ID ${item.id} (${item.imageSrc})`);
    }
    verifiedCount++;

    // Step 3: Generate 280x280 lightweight thumbnail
    await sharp(galleryOutPath)
      .resize(THUMB_SIZE, THUMB_SIZE, { kernel: sharp.kernel.lanczos3 })
      .webp({ quality: 80, effort: 4 })
      .toFile(thumbOutPath);

    item.thumbSrc = `/sites/visualcodes/thumbs/${thumbFilename}`;

    if (item.id % 30 === 0 || item.id === 222) {
      console.log(`Processed & verified ${item.id}/222...`);
    }
  }

  console.log(`222 / 222 verified (${tunedCount} auto-tuned for scan contrast) with exact URL: ${TARGET_URL}`);

  // Step 4: Write temporary contact sheets for visual inspection of all 222 artworks
  await buildContactSheets(items);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
