import QRCode from "qrcode";
import jsQR from "jsqr";

export type SubjectShape = "ellipse" | "rectangle" | "off";
export type OutputFormat = "card" | "stamp";
export type ExportScale = 1 | 2 | 4 | 6 | 8;

export const EXPORT_DIMENSIONS: Record<ExportScale, number> = {
  1: 703,
  2: 1443,
  4: 2886,
  6: 4329,
  8: 5772,
};

export interface StudioState {
  link: string;
  zoom: number;
  posX: number; // -50..50
  posY: number; // -50..50
  brightness: number; // 0.5..1.5
  contrast: number; // 0.5..1.5
  saturation: number; // 0..2
  opacity: number; // 0..100
  subjectShape: SubjectShape;
  outlineOnly: boolean;
  subjectX: number; // -50..50
  subjectY: number; // -50..50
  subjectWidth: number; // 15..95
  subjectHeight: number; // 15..95
  softEdge: number; // 0..100
  dotsOnSubject: number; // 0..100
  dotsOnBackground: number; // 0..100
  scanProtection: number; // 0..100
  format: OutputFormat;
  scale: ExportScale;
}

export const DEFAULT_STUDIO_STATE: StudioState = {
  link: "https://example.com",
  zoom: 1,
  posX: 0,
  posY: 0,
  brightness: 1,
  contrast: 1,
  saturation: 1,
  opacity: 100,
  subjectShape: "ellipse",
  outlineOnly: true,
  subjectX: 0,
  subjectY: 8,
  subjectWidth: 58,
  subjectHeight: 80,
  softEdge: 35,
  dotsOnSubject: 40,
  dotsOnBackground: 100,
  scanProtection: 50,
  format: "card",
  scale: 4,
};

export interface QrMatrixInfo {
  size: number;
  data: Uint8Array;
  normalizedPayload: string;
}

export function normalizePayload(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return " ";
  return /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

export function createQrMatrix(text: string): QrMatrixInfo {
  const normalizedPayload = normalizePayload(text);
  const qr = QRCode.create(normalizedPayload, { errorCorrectionLevel: "H" });
  return {
    size: qr.modules.size,
    data: qr.modules.data,
    normalizedPayload,
  };
}

function getAlignmentPositions(version: number): number[] {
  if (version <= 1) return [];
  const count = Math.floor(version / 7) + 2;
  const step = Math.floor((version * 8 + count * 3 + 5) / (count * 4 - 4)) * 2;
  const pos = [6];
  for (let p = version * 4 + 10; pos.length < count; p -= step) {
    pos.splice(1, 0, p);
  }
  return pos;
}

function getAlignmentCenters(size: number): [number, number][] {
  const version = Math.round((size - 17) / 4);
  const pos = getAlignmentPositions(version);
  const centers: [number, number][] = [];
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

function isFinderRegion(r: number, c: number, size: number): boolean {
  return (r < 8 && c < 8) || (r < 8 && c >= size - 8) || (r >= size - 8 && c < 8);
}

function isAlignmentRegion(r: number, c: number, centers: [number, number][]): boolean {
  return centers.some(([cr, cc]) => Math.abs(r - cr) <= 2 && Math.abs(c - cc) <= 2);
}

function isFormatRegion(r: number, c: number, size: number): boolean {
  return (r === 8 && (c <= 8 || c >= size - 8)) || (c === 8 && (r <= 8 || r >= size - 8));
}

function isVersionRegion(r: number, c: number, size: number): boolean {
  return (
    size >= 45 &&
    ((r < 6 && c >= size - 11 && c < size - 8) || (c < 6 && r >= size - 11 && r < size - 8))
  );
}

type ModuleKind = "skip" | "full" | "fixed" | "dot";

function classifyModule(
  r: number,
  c: number,
  size: number,
  centers: [number, number][]
): ModuleKind {
  if (isFinderRegion(r, c, size) || isAlignmentRegion(r, c, centers)) return "skip";
  if (r === 6 || c === 6) return "full";
  if (isFormatRegion(r, c, size) || isVersionRegion(r, c, size)) return "fixed";
  return "dot";
}

function drawFinderPattern(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  m: number
) {
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(x - m, y - m, 9 * m, 9 * m);
  ctx.fillStyle = "#000000";
  ctx.fillRect(x, y, 7 * m, 7 * m);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(x + m, y + m, 5 * m, 5 * m);
  ctx.fillStyle = "#000000";
  ctx.fillRect(x + 2 * m, y + 2 * m, 3 * m, 3 * m);
}

function drawAlignmentPattern(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  m: number
) {
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(x - 0.35 * m, y - 0.35 * m, 5.7 * m, 5.7 * m);
  ctx.fillStyle = "#000000";
  ctx.fillRect(x, y, 5 * m, 5 * m);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(x + m, y + m, 3 * m, 3 * m);
  ctx.fillStyle = "#000000";
  ctx.fillRect(x + 2 * m, y + 2 * m, m, m);
}

function applyPixelAdjustments(
  imageData: ImageData,
  brightness: number,
  contrast: number,
  saturation: number
): ImageData {
  const d = imageData.data;
  const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);
  for (let i = 0; i < d.length; i += 4) {
    const r = (d[i] * brightness - 127.5) * contrast + 127.5;
    const g = (d[i + 1] * brightness - 127.5) * contrast + 127.5;
    const b = (d[i + 2] * brightness - 127.5) * contrast + 127.5;
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    d[i] = clamp(l + (r - l) * saturation);
    d[i + 1] = clamp(l + (g - l) * saturation);
    d[i + 2] = clamp(l + (b - l) * saturation);
  }
  return imageData;
}

function drawFilteredImage(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  span: number,
  state: StudioState,
  image: HTMLImageElement | null
) {
  if (!image || image.naturalWidth <= 0 || state.opacity <= 0) return;

  const iw = image.naturalWidth || span;
  const ih = image.naturalHeight || span;
  const coverScale = Math.max(span / iw, span / ih) * state.zoom;
  const dx = ((state.posX / 100) * span) / 2;
  const dy = ((state.posY / 100) * span) / 2;
  const needsFilter =
    state.brightness !== 1 || state.contrast !== 1 || state.saturation !== 1;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, state.opacity / 100));

  if (needsFilter) {
    const bufSize = Math.max(128, Math.min(Math.ceil(span), 4096, Math.max(iw, ih)));
    const buf = document.createElement("canvas");
    buf.width = bufSize;
    buf.height = bufSize;
    const bctx = buf.getContext("2d", { willReadFrequently: true });
    if (bctx) {
      const f = bufSize / span;
      bctx.drawImage(
        image,
        ((span - iw * coverScale) / 2 + dx) * f,
        ((span - ih * coverScale) / 2 + dy) * f,
        iw * coverScale * f,
        ih * coverScale * f
      );
      const adjusted = applyPixelAdjustments(
        bctx.getImageData(0, 0, bufSize, bufSize),
        state.brightness,
        state.contrast,
        state.saturation
      );
      bctx.putImageData(adjusted, 0, 0);
      ctx.drawImage(buf, ox, oy, span, span);
    }
  } else {
    ctx.beginPath();
    ctx.rect(ox, oy, span, span);
    ctx.clip();
    const dw = iw * coverScale;
    const dh = ih * coverScale;
    ctx.drawImage(image, ox + (span - dw) / 2 + dx, oy + (span - dh) / 2 + dy, dw, dh);
  }

  ctx.restore();
}

function computeSubjectMask(nx: number, ny: number, state: StudioState): number {
  if (state.subjectShape === "off") return 0;

  const cx = 0.5 + state.subjectX / 100;
  const cy = 0.5 + state.subjectY / 100;
  const rx = Math.max(0.01, state.subjectWidth / 200);
  const ry = Math.max(0.01, state.subjectHeight / 200);

  const dx = Math.abs(nx - cx) / rx;
  const dy = Math.abs(ny - cy) / ry;
  const dist =
    state.subjectShape === "rectangle" ? Math.max(dx, dy) : Math.hypot(dx, dy);

  const inner = 1 - state.softEdge / 100;
  if (dist <= inner) return 1;
  if (dist >= 1) return 0;
  const t = (1 - dist) / Math.max(0.0001, 1 - inner);
  return t * t * (3 - 2 * t);
}

function computeModuleOpacities(
  matrix: QrMatrixInfo,
  centers: [number, number][],
  state: StudioState,
  image: HTMLImageElement | null
): { op: Float32Array; risk: number } {
  const { size, data } = matrix;
  const op = new Float32Array(size * size).fill(1);
  const bgOp = state.dotsOnBackground / 100;
  const subjOp = state.dotsOnSubject / 100;
  const guard = state.scanProtection / 100;
  const minContrast = guard > 0 ? 0.15 + 0.35 * guard : 0;

  // Sample underlying image luma at 6x6 subpixels per module
  const sampleDim = size * 6;
  const lumaGrid = new Float32Array(size * size).fill(1);

  if (image && image.naturalWidth > 0 && state.opacity > 0 && typeof document !== "undefined") {
    const sampleCanvas = document.createElement("canvas");
    sampleCanvas.width = sampleDim;
    sampleCanvas.height = sampleDim;
    const sctx = sampleCanvas.getContext("2d", { willReadFrequently: true });
    if (sctx) {
      sctx.fillStyle = "#ffffff";
      sctx.fillRect(0, 0, sampleDim, sampleDim);
      drawFilteredImage(sctx, 0, 0, sampleDim, state, image);
      const px = sctx.getImageData(0, 0, sampleDim, sampleDim).data;
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          let sum = 0;
          for (let sr = r * 6; sr < r * 6 + 6; sr++) {
            for (let sc = c * 6; sc < c * 6 + 6; sc++) {
              const idx = (sr * sampleDim + sc) * 4;
              sum += 0.299 * px[idx] + 0.587 * px[idx + 1] + 0.114 * px[idx + 2];
            }
          }
          lumaGrid[r * size + c] = sum / 9180; // 36 * 255
        }
      }
    }
  }

  let riskCount = 0;
  let totalDots = 0;

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (classifyModule(r, c, size, centers) !== "dot") continue;
      totalDots++;
      const mask = computeSubjectMask((c + 0.5) / size, (r + 0.5) / size, state);
      let alpha = bgOp + (subjOp - bgOp) * mask;

      const luma = lumaGrid[r * size + c];
      const isDark = data[r * size + c] === 1;
      const gap = Math.abs(luma - (isDark ? 0 : 1));
      const alreadyMatches = isDark ? luma < 0.35 : luma > 0.65;

      if (minContrast > 0 && !alreadyMatches && gap > 0.001 && alpha * gap < minContrast) {
        alpha = Math.min(1, Math.max(alpha, minContrast / gap));
      }

      op[r * size + c] = alpha;
      if (!alreadyMatches && alpha * gap < 0.25) {
        riskCount++;
      }
    }
  }

  return { op, risk: totalDots > 0 ? riskCount / totalDots : 0 };
}

function punchStampPerforations(
  ctx: CanvasRenderingContext2D,
  canvasSize: number,
  modulePx: number
) {
  const count = Math.max(8, Math.round(canvasSize / (modulePx * 2.2)));
  const step = canvasSize / count;
  const radius = step * 0.3;

  ctx.save();
  ctx.globalCompositeOperation = "destination-out";
  ctx.beginPath();
  for (let i = 0; i <= count; i++) {
    const pos = i * step;
    for (const [cx, cy] of [
      [pos, 0],
      [pos, canvasSize],
      [0, pos],
      [canvasSize, pos],
    ]) {
      ctx.moveTo(cx + radius, cy);
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    }
  }
  ctx.fill();
  ctx.restore();
}

function easeOutCubic(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return 1 - Math.pow(1 - c, 3);
}

function pseudoRand(r: number, c: number): number {
  const n = Math.sin(r * 12.9898 + c * 78.233) * 43758.5453;
  return n - Math.floor(n);
}

export interface RenderResult {
  risk: number;
}

export function renderVisualQr(
  ctx: CanvasRenderingContext2D,
  canvasSize: number,
  matrix: QrMatrixInfo,
  state: StudioState,
  image: HTMLImageElement | null,
  options: { drawOutline: boolean; introTime?: number | null }
): RenderResult {
  const { size, data } = matrix;
  const centers = getAlignmentCenters(size);
  const quiet = 4;
  const modulePx = canvasSize / (size + quiet * 2);
  const qrOrigin = quiet * modulePx;
  const qrSpan = size * modulePx;
  const intro = options.introTime ?? null;

  ctx.save();
  ctx.clearRect(0, 0, canvasSize, canvasSize);

  // White card base
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvasSize, canvasSize);

  // Artwork image inside QR grid
  drawFilteredImage(ctx, qrOrigin, qrOrigin, qrSpan, state, image);

  // Luma-aware module opacities
  const { op, risk } = computeModuleOpacities(matrix, centers, state, image);
  const dotSize = modulePx * 0.38;
  const dotPad = (modulePx - dotSize) / 2;

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const kind = classifyModule(r, c, size, centers);
      if (kind === "skip") continue;

      const x = qrOrigin + c * modulePx;
      let y = qrOrigin + r * modulePx;
      let animAlpha = 1;

      if (intro !== null) {
        animAlpha = easeOutCubic((intro - 0.4 - pseudoRand(r, c) * 0.9) / 0.35);
        if (animAlpha <= 0) continue;
        y -= (1 - animAlpha) * modulePx * 3;
      }

      ctx.fillStyle = data[r * size + c] === 1 ? "#000000" : "#ffffff";
      if (kind === "full" || kind === "fixed") {
        ctx.globalAlpha = animAlpha;
        ctx.fillRect(x, y, modulePx + 0.3, modulePx + 0.3);
      } else {
        ctx.globalAlpha = op[r * size + c] * animAlpha;
        ctx.fillRect(x + dotPad, y + dotPad, dotSize, dotSize);
      }
      ctx.globalAlpha = 1;
    }
  }

  // Alignment patterns
  const alignAlpha = intro === null ? 1 : easeOutCubic((intro - 1.2) / 0.4);
  if (alignAlpha > 0) {
    ctx.globalAlpha = alignAlpha;
    for (const [ar, ac] of centers) {
      drawAlignmentPattern(
        ctx,
        qrOrigin + (ac - 2) * modulePx,
        qrOrigin + (ar - 2) * modulePx,
        modulePx
      );
    }
  }

  // Finder patterns
  const finderAlpha = intro === null ? 1 : easeOutCubic(intro / 0.5);
  if (finderAlpha > 0) {
    ctx.globalAlpha = finderAlpha;
    const finderCoords: [number, number][] = [
      [qrOrigin, qrOrigin],
      [qrOrigin + (size - 7) * modulePx, qrOrigin],
      [qrOrigin, qrOrigin + (size - 7) * modulePx],
    ];
    for (const [fx, fy] of finderCoords) {
      const s = 0.6 + 0.4 * finderAlpha;
      const half = 3.5 * modulePx;
      ctx.save();
      ctx.translate(fx + half, fy + half);
      ctx.scale(s, s);
      drawFinderPattern(ctx, -half, -half, modulePx);
      ctx.restore();
    }
  }
  ctx.globalAlpha = 1;

  // Stamp scalloped perforations
  if (state.format === "stamp") {
    punchStampPerforations(ctx, canvasSize, modulePx);
  }

  // Preview-only subject outline
  if (options.drawOutline && state.subjectShape !== "off") {
    const outlineProgress = intro === null ? 1 : easeOutCubic((intro - 1.7) / 0.8);
    if (outlineProgress > 0) {
      const cx = qrOrigin + (0.5 + state.subjectX / 100) * qrSpan;
      const cy = qrOrigin + (0.5 + state.subjectY / 100) * qrSpan;
      const rx = (state.subjectWidth / 200) * qrSpan;
      const ry = (state.subjectHeight / 200) * qrSpan;
      const scale = canvasSize / 900;

      ctx.save();
      ctx.beginPath();
      if (state.subjectShape === "rectangle") {
        ctx.roundRect(cx - rx, cy - ry, rx * 2, ry * 2, Math.min(rx, ry, 28));
      } else {
        ctx.ellipse(
          cx,
          cy,
          rx,
          ry,
          0,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * outlineProgress
        );
      }
      ctx.fillStyle = "#111111";
      ctx.strokeStyle = "#111111";
      ctx.lineWidth = 3 * scale;
      ctx.setLineDash([12 * scale, 9 * scale]);
      ctx.lineCap = "round";
      ctx.globalAlpha = 0.05 * outlineProgress;
      ctx.fill();
      ctx.globalAlpha = 0.85;
      ctx.stroke();
      ctx.restore();
    }
  }

  ctx.restore();
  return { risk };
}

export interface ReadabilityReport {
  status: "good" | "warn" | "bad";
  label: string;
  detail: string;
}

export async function checkQrReadability(
  matrix: QrMatrixInfo,
  state: StudioState,
  image: HTMLImageElement | null,
  risk: number
): Promise<ReadabilityReport> {
  if (typeof document === "undefined") {
    return { status: "good", label: "", detail: "" };
  }

  const baseCanvas = document.createElement("canvas");
  baseCanvas.width = 720;
  baseCanvas.height = 720;
  const bctx = baseCanvas.getContext("2d");
  if (!bctx) return { status: "good", label: "", detail: "" };

  renderVisualQr(bctx, 720, matrix, { ...state, format: "card" }, image, {
    drawOutline: false,
  });

  // Try native BarcodeDetector first if available, else jsQR
  const testSizes = [360, 240, 170];
  const passedSizes: number[] = [];

  const hasBarcodeDetector =
    typeof window !== "undefined" &&
    "BarcodeDetector" in window &&
    typeof (window as unknown as { BarcodeDetector: { getSupportedFormats?: () => Promise<string[]> } })
      .BarcodeDetector?.getSupportedFormats === "function";

  if (hasBarcodeDetector) {
    try {
      const BD = (
        window as unknown as {
          BarcodeDetector: {
            new (opts: { formats: string[] }): {
              detect: (src: HTMLCanvasElement) => Promise<{ rawValue: string }[]>;
            };
            getSupportedFormats: () => Promise<string[]>;
          };
        }
      ).BarcodeDetector;
      const formats = await BD.getSupportedFormats();
      if (formats.includes("qr_code")) {
        const detector = new BD({ formats: ["qr_code"] });
        for (const sz of testSizes) {
          const probe = document.createElement("canvas");
          probe.width = sz;
          probe.height = sz;
          const pctx = probe.getContext("2d");
          if (!pctx) continue;
          pctx.filter = "blur(0.7px)";
          pctx.drawImage(baseCanvas, 0, 0, sz, sz);
          const res = await detector.detect(probe);
          if (res.some((item) => item.rawValue === matrix.normalizedPayload)) {
            passedSizes.push(sz);
          }
        }
        if (passedSizes.length === testSizes.length) {
          return { status: "good", label: "", detail: "" };
        }
        if (passedSizes.length > 0) {
          return {
            status: "warn",
            label: `Check · readable down to ${Math.min(...passedSizes)}px`,
            detail: "Only readable at larger sizes: it may struggle from far away or printed small",
          };
        }
        return {
          status: "bad",
          label: "Check · not readable",
          detail: "The browser QR reader cannot decode it: raise Scan protection or shorten the link",
        };
      }
    } catch {
      // Fall through to jsQR
    }
  }

  // jsQR fallback
  for (const sz of testSizes) {
    const probe = document.createElement("canvas");
    probe.width = sz;
    probe.height = sz;
    const pctx = probe.getContext("2d", { willReadFrequently: true });
    if (!pctx) continue;
    pctx.drawImage(baseCanvas, 0, 0, sz, sz);
    const imgData = pctx.getImageData(0, 0, sz, sz);
    const decoded = jsQR(imgData.data, sz, sz, { inversionAttempts: "dontInvert" });
    if (decoded && decoded.data) {
      passedSizes.push(sz);
    }
  }

  if (passedSizes.length === testSizes.length) {
    return { status: "good", label: "", detail: "" };
  }
  if (passedSizes.length > 0 && risk <= 0.1) {
    return {
      status: "warn",
      label: `Check · readable down to ${Math.min(...passedSizes)}px`,
      detail: "Only readable at larger sizes: raise Scan protection if printing small",
    };
  }

  // Fallback luma risk estimate
  const pct = Math.round(risk * 100);
  const dense = matrix.size > 41;
  if (risk <= 0.03 && !dense && passedSizes.length > 0) {
    return { status: "good", label: "", detail: "" };
  }
  if (risk <= 0.1) {
    return {
      status: "warn",
      label: "Estimate · may be hard to scan",
      detail: `${pct}% of the dots barely stand out. Raise Scan protection or shorten the link.`,
    };
  }
  return {
    status: "bad",
    label: "Estimate · likely unreadable",
    detail: `${pct}% of the dots barely stand out. Raise Scan protection or lower the image opacity.`,
  };
}
