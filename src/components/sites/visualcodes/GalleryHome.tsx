"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ARTWORKS, TOTAL_ARTWORKS, type ArtworkItem } from "@/data/visualcodes/artworks";
import { Backdrop } from "./Backdrop";

type GalleryMode = "spiral" | "orbit" | "helix" | "tunnel" | "wave";

const MODES: { id: GalleryMode; label: string }[] = [
  { id: "spiral", label: "Spiral" },
  { id: "orbit", label: "Orbit" },
  { id: "helix", label: "Helix" },
  { id: "tunnel", label: "Tunnel" },
  { id: "wave", label: "Wave" },
];

const ITEM_SIZE = 100;
const AUTO_ROTATE_DEG = 4.6;
const DEPTH_FOG = 0.55;
const PARALLAX_STRENGTH = 1;
const FLOAT_PCT = 100;
const SPIRAL_RADIUS_FACTOR = 0.72;
const SPIRAL_SCALE = 1.26;
const ORBIT_RADIUS_FACTOR = 0.8;
const ORBIT_ZOOM_MIN = -0.45;
const ORBIT_ZOOM_MAX = 0.85;
const ORBIT_ZOOM_DEFAULT = -0.3;
const GENERIC_ZOOM_MIN = -0.55;
const GENERIC_ZOOM_MAX = 0.45;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const FRONT_RES_MULT = 2;
const HOVER_SLOWDOWN = 0.35;
const HOVER_SCALE = 1.06;
const CORNER_RADIUS = 8;
const PARALLAX_ORIGIN = { x: 90, y: 60 };
const PARALLAX_CAMERA = 18;
const PARALLAX_TITLE = 6;
const DEPTH_JITTER = 0.4;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function wrapMod(val: number, mod: number): number {
  return ((val % mod) + mod) % mod;
}

function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 1831565813) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildInterleavedSequence(): number[] {
  const originals = Array.from({ length: 48 }, (_, i) => i);
  const additions = Array.from({ length: Math.max(0, ARTWORKS.length - 48) }, (_, i) => 48 + i);

  const rngA = createRng(7919);
  for (let i = originals.length - 1; i > 0; i--) {
    const j = Math.floor(rngA() * (i + 1));
    [originals[i], originals[j]] = [originals[j], originals[i]];
  }

  const rngB = createRng(4242);
  for (let i = additions.length - 1; i > 0; i--) {
    const j = Math.floor(rngB() * (i + 1));
    [additions[i], additions[j]] = [additions[j], additions[i]];
  }

  const seq: number[] = [];
  let oi = 0;
  let ai = 0;
  while (oi < originals.length || ai < additions.length) {
    if (oi < originals.length) {
      seq.push(originals[oi++]);
    }
    const batch = ai + 3 <= additions.length ? (seq.length % 7 === 0 ? 4 : 3) : additions.length - ai;
    for (let k = 0; k < batch && ai < additions.length; k++) {
      seq.push(additions[ai++]);
    }
  }
  return seq;
}

const INTERLEAVED_SEQUENCE = buildInterleavedSequence();

function getResponsiveConfig(width: number) {
  if (width <= 809.98) {
    return {
      fov: 70,
      cameraDistance: 7.5,
      ringRadius: 4.5,
      rowSpacing: 5.8,
      cardSize: 1.18,
      rings: 4,
      perRing: 10,
    };
  }
  if (width < 1024) {
    return {
      fov: 60,
      cameraDistance: 11,
      ringRadius: 6.5,
      rowSpacing: 5,
      cardSize: 1.5,
      rings: 5,
      perRing: 12,
    };
  }
  return {
    fov: 50,
    cameraDistance: 13,
    ringRadius: 7.8,
    rowSpacing: 7,
    cardSize: 1.7,
    rings: 5,
    perRing: 12,
  };
}

interface GalleryCard {
  index: number;
  row: number;
  slot: number;
  globeY: number;
  globeRadius: number;
  globeAngle: number;
  spiralAngle: number;
  spiralOffsetY: number;
  initialSourceIndex: number;
  depth: number;
  floatDuration: number;
  floatDelay: number;
  floatTilt: number;
}

interface LayoutMetrics {
  cfg: ReturnType<typeof getResponsiveConfig>;
  rings: number;
  perRing: number;
  totalCards: number;
  perspective: number;
  unit: number;
  cardSize: number;
  ringRadius: number;
  spiralRadius: number;
  orbitRadius: number;
  totalHeight: number;
  ringBaseY: number[];
  cards: GalleryCard[];
  initialRotation: number;
}

interface AnimState {
  rotation: number;
  spinBoost: number;
  scroll: number;
  scrollTarget: number;
  orbitZoom: number;
  orbitZoomTarget: number;
  zoomOffset: number;
  zoomOffsetTarget: number;
  speedFactor: number;
  pointerX: number;
  pointerY: number;
  parallaxX: number;
  parallaxY: number;
  hoveredCard: HTMLDivElement | null;
  touchY: number | null;
  touchX: number | null;
}

interface ModePoint {
  x: number;
  y: number;
  z: number;
  depth: number;
  reach: number;
  scale: number;
  extraOpacity: number;
  epoch: number;
}

function computeSingleModePos(
  mode: GalleryMode,
  card: GalleryCard,
  st: AnimState,
  layout: LayoutMetrics
): ModePoint {
  const { rings, perRing, totalCards } = layout;

  if (mode === "spiral") {
    const sAngle = card.spiralAngle + st.rotation;
    const sRad = (layout.spiralRadius + card.depth) * layout.unit;
    const rawRingPos = layout.ringBaseY[card.row] + st.scroll + layout.totalHeight / 2;
    const epoch = Math.floor(rawRingPos / layout.totalHeight);
    const ringY = wrapMod(rawRingPos, layout.totalHeight) - layout.totalHeight / 2;
    const x = Math.sin(sAngle) * sRad;
    const y = (ringY - card.spiralOffsetY) * layout.unit;
    const depth = Math.cos(sAngle) * sRad;
    const z = depth + st.zoomOffset * layout.perspective;
    return { x, y, z, depth, reach: sRad, scale: SPIRAL_SCALE, extraOpacity: 1, epoch };
  }

  if (mode === "orbit") {
    const gAngle = card.globeAngle + st.rotation;
    const gRad = (layout.orbitRadius + card.depth) * layout.unit;
    const x = Math.sin(gAngle) * card.globeRadius * gRad;
    const y = -card.globeY * gRad;
    const depth = Math.cos(gAngle) * card.globeRadius * gRad;
    const z = depth + st.orbitZoom * layout.perspective;
    const epoch = Math.floor((gAngle - Math.PI) / (Math.PI * 2));
    return { x, y, z, depth, reach: gRad, scale: 1, extraOpacity: 1, epoch };
  }

  if (mode === "helix") {
    const strand = card.index % 2;
    const step = Math.floor(card.index / 2);
    const totalSteps = totalCards / 2;
    const helixHeight = layout.totalHeight * 1.45;
    const baseY = (step / totalSteps - 0.5) * helixHeight;
    const rawHelix = baseY + st.scroll * 1.15 + helixHeight / 2;
    const epoch = Math.floor(rawHelix / helixHeight);
    const wrappedY = wrapMod(rawHelix, helixHeight) - helixHeight / 2;
    const angle = step * 0.44 + strand * Math.PI + st.rotation * 1.1;
    const hRad = (layout.ringRadius * 0.8 + card.depth * 0.6) * layout.unit;
    const x = Math.sin(angle) * hRad;
    const y = wrappedY * layout.unit;
    const depth = Math.cos(angle) * hRad;
    const z = depth + st.zoomOffset * layout.perspective;
    return { x, y, z, depth, reach: hRad, scale: 1.12, extraOpacity: 1, epoch };
  }

  if (mode === "tunnel") {
    const rawTunnel = card.row / rings + st.scroll * 0.045;
    const epoch = Math.floor(rawTunnel);
    const zProgress = wrapMod(rawTunnel, 1);
    const zWorld = (-2.15 + zProgress * 2.7) * layout.perspective;
    const tAngle = (card.slot / perRing) * Math.PI * 2 + card.row * 0.28 + st.rotation * 0.7;
    const radialJitter = card.slot % 2 === 0 ? 0.32 : -0.22;
    const tRad = (layout.ringRadius * 1.02 + radialJitter + card.depth * 0.5) * layout.unit;
    const x = Math.sin(tAngle) * tRad;
    const y = Math.cos(tAngle) * tRad * 0.78;
    const z = zWorld + st.zoomOffset * layout.perspective * 0.65;
    const depth = z + 0.12 * layout.perspective;
    const extraOpacity = smoothstep(0, 0.14, zProgress) * (1 - smoothstep(0.84, 1, zProgress));
    return { x, y, z, depth, reach: tRad, scale: 1.08, extraOpacity, epoch };
  }

  // "wave" — 3D kinetic sinusoidal ribbon
  const rows = 3;
  const cols = Math.ceil(totalCards / rows);
  const row = card.index % rows;
  const col = Math.floor(card.index / rows);
  const rawU = col / cols + st.scroll * 0.028 + st.rotation * 0.055;
  const epoch = Math.floor(rawU);
  const u = wrapMod(rawU, 1);
  const spreadX = layout.ringRadius * 2.55 * layout.unit;
  const x = (u - 0.5) * spreadX;
  const phase = (u - 0.5) * Math.PI * 2.6 + row * 1.05 + st.rotation * 0.65;
  const y =
    ((row - 1) * layout.cfg.rowSpacing * 0.54 +
      Math.sin(phase) * layout.cfg.rowSpacing * 0.38) *
    layout.unit;
  const reach = layout.ringRadius * 0.72 * layout.unit;
  const depth = Math.cos(phase) * (layout.ringRadius * 0.68 + card.depth * 0.45) * layout.unit;
  const z = depth + st.zoomOffset * layout.perspective;
  const edgeDist = Math.min(u, 1 - u);
  const extraOpacity = clamp(edgeDist / 0.085, 0, 1);
  return { x, y, z, depth, reach, scale: 1.08, extraOpacity, epoch };
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return target.isContentEditable;
}

export function GalleryHome() {
  const router = useRouter();
  const [mode, setMode] = useState<GalleryMode>("spiral");
  const [aboutOpen, setAboutOpen] = useState(false);
  const [browseOpen, setBrowseOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [closingViewer, setClosingViewer] = useState(false);
  const [viewport, setViewport] = useState({ width: 1440, height: 900 });
  const [cursorVisible, setCursorVisible] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const viewerRef = useRef<HTMLDivElement | null>(null);
  const browseRef = useRef<HTMLDivElement | null>(null);
  const layerRefs = useRef<(HTMLDivElement | null)[]>([]);
  const ringRefs = useRef<(HTMLDivElement | null)[]>([]);
  const cardRefs = useRef<{ back: (HTMLDivElement | null)[]; front: (HTMLDivElement | null)[] }>({
    back: [],
    front: [],
  });
  const imgRefs = useRef<{ back: (HTMLImageElement | null)[]; front: (HTMLImageElement | null)[] }>({
    back: [],
    front: [],
  });
  const slotSourceIndexRef = useRef<number[]>([]);
  const slotEpochRef = useRef<number[]>([]);
  const titleWrapRef = useRef<HTMLDivElement | null>(null);
  const cursorRef = useRef<HTMLDivElement | null>(null);

  const modeWeightsRef = useRef<number[]>([1, 0, 0, 0, 0]);
  const targetModeIdxRef = useRef<number>(0);
  const pressedKeysRef = useRef<Set<string>>(new Set());
  const activeIndexRef = useRef<number | null>(null);
  const browseOpenRef = useRef<boolean>(false);
  const resumeRafRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    targetModeIdxRef.current = MODES.findIndex((m) => m.id === mode);
  }, [mode]);

  useEffect(() => {
    activeIndexRef.current = activeIndex;
    browseOpenRef.current = browseOpen;
    if (activeIndex !== null || browseOpen) {
      pressedKeysRef.current.clear();
    } else {
      resumeRafRef.current?.();
    }
  }, [activeIndex, browseOpen]);

  const animStateRef = useRef<AnimState>({
    rotation: 0,
    spinBoost: 0,
    scroll: 0,
    scrollTarget: 0,
    orbitZoom: ORBIT_ZOOM_DEFAULT,
    orbitZoomTarget: ORBIT_ZOOM_DEFAULT,
    zoomOffset: 0,
    zoomOffsetTarget: 0,
    speedFactor: 1,
    pointerX: 0,
    pointerY: 0,
    parallaxX: 0,
    parallaxY: 0,
    hoveredCard: null,
    touchY: null,
    touchX: null,
  });

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      if (w > 0 && h > 0) {
        setViewport((prev) =>
          prev.width === w && prev.height === h ? prev : { width: w, height: h }
        );
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const layout = useMemo<LayoutMetrics>(() => {
    const cfg = getResponsiveConfig(viewport.width);
    const { rings, perRing } = cfg;
    const totalCards = rings * perRing;
    const perspective = viewport.height / 2 / Math.tan((cfg.fov * Math.PI) / 360);
    const unit = perspective / cfg.cameraDistance;
    const cardSize = cfg.cardSize * Math.min(1.3, Math.max(0.6, ITEM_SIZE / 100));
    const ringRadius = cfg.ringRadius;
    const spiralRadius = ringRadius * SPIRAL_RADIUS_FACTOR;
    const orbitRadius = ringRadius * ORBIT_RADIUS_FACTOR;
    const totalHeight = rings * cfg.rowSpacing;
    const midRing = (rings - 1) / 2;
    const ringBaseY = Array.from({ length: rings }, (_, i) => (i - midRing) * cfg.rowSpacing);

    const cards: GalleryCard[] = [];
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < perRing; s++) {
        const crng = createRng(r * 131 + s * 977 + 5);
        const idx = r * perRing + s;
        const globeY = 1 - (2 * (idx + 0.5)) / totalCards;
        cards.push({
          index: idx,
          row: r,
          slot: s,
          globeY,
          globeRadius: Math.sqrt(Math.max(0, 1 - globeY * globeY)),
          globeAngle: idx * GOLDEN_ANGLE,
          spiralAngle: (s / perRing) * Math.PI * 2,
          spiralOffsetY: (s / perRing - 0.5) * cfg.rowSpacing,
          initialSourceIndex: INTERLEAVED_SEQUENCE[idx % INTERLEAVED_SEQUENCE.length],
          depth: (crng() * 2 - 1) * DEPTH_JITTER * cardSize * (FLOAT_PCT / 100),
          floatDuration: 6 + crng() * 4,
          floatDelay: crng() * 10,
          floatTilt: (crng() < 0.5 ? -1 : 1) * (0.6 + crng() * 0.9),
        });
      }
    }

    return {
      cfg,
      rings,
      perRing,
      totalCards,
      perspective,
      unit,
      cardSize,
      ringRadius,
      spiralRadius,
      orbitRadius,
      totalHeight,
      ringBaseY,
      cards,
      initialRotation: Math.PI / perRing,
    };
  }, [viewport.width, viewport.height]);

  // Reset slot tracking arrays whenever layout pool size changes
  useEffect(() => {
    slotSourceIndexRef.current = layout.cards.map((c) => c.initialSourceIndex);
    slotEpochRef.current = new Array(layout.cards.length).fill(0);
  }, [layout]);

  const computeBlendedPos = useCallback(
    (card: GalleryCard): ModePoint & { dominantEpoch: number } => {
      const weights = modeWeightsRef.current;
      const st = animStateRef.current;
      let x = 0;
      let y = 0;
      let z = 0;
      let depth = 0;
      let reach = 0;
      let scale = 0;
      let extraOpacity = 0;
      let dominantWeight = -1;
      let dominantEpoch = 0;

      for (let i = 0; i < MODES.length; i++) {
        const w = weights[i];
        if (w <= 0.0005) continue;
        const pt = computeSingleModePos(MODES[i].id, card, st, layout);
        x += pt.x * w;
        y += pt.y * w;
        z += pt.z * w;
        depth += pt.depth * w;
        reach += pt.reach * w;
        scale += pt.scale * w;
        extraOpacity += pt.extraOpacity * w;
        if (w > dominantWeight) {
          dominantWeight = w;
          dominantEpoch = pt.epoch;
        }
      }

      return {
        x,
        y,
        z,
        depth,
        reach: Math.max(1, reach),
        scale,
        extraOpacity,
        epoch: dominantEpoch,
        dominantEpoch,
      };
    },
    [layout]
  );

  const openMostCenteredCard = useCallback(() => {
    const st = animStateRef.current;
    if (st.hoveredCard) {
      const idxAttr = st.hoveredCard.getAttribute("data-source-index");
      if (idxAttr !== null) {
        setActiveIndex(Number(idxAttr));
        return;
      }
    }
    let bestCardIdx = 0;
    let bestScore = Infinity;
    for (let i = 0; i < layout.cards.length; i++) {
      const pos = computeBlendedPos(layout.cards[i]);
      if (pos.depth < 0) continue;
      const dist = Math.hypot(pos.x, pos.y) - pos.depth * 0.25;
      if (dist < bestScore) {
        bestScore = dist;
        bestCardIdx = i;
      }
    }
    const sourceIdx =
      slotSourceIndexRef.current[bestCardIdx] ?? layout.cards[bestCardIdx].initialSourceIndex;
    setActiveIndex(sourceIdx);
  }, [layout, computeBlendedPos]);

  const closeViewer = useCallback(() => {
    setClosingViewer(true);
    window.setTimeout(() => {
      setActiveIndex(null);
      setClosingViewer(false);
    }, 180);
  }, []);

  const stepViewer = useCallback((delta: number) => {
    setActiveIndex((prev) => {
      if (prev === null) return null;
      return (prev + delta + ARTWORKS.length) % ARTWORKS.length;
    });
  }, []);

  // Preload neighbor Lightbox images for instant stepping through all 222 artworks
  useEffect(() => {
    if (activeIndex === null) return;
    viewerRef.current?.focus({ preventScroll: true });
    const offsets = [-1, 1, 2];
    offsets.forEach((off) => {
      const target = ARTWORKS[(activeIndex + off + ARTWORKS.length) % ARTWORKS.length];
      if (target) {
        const pre = new Image();
        pre.decoding = "async";
        pre.src = target.imageSrc;
      }
    });
  }, [activeIndex]);

  useEffect(() => {
    if (browseOpen) {
      browseRef.current?.focus({ preventScroll: true });
    }
  }, [browseOpen]);

  // Global keyboard handler (Lightbox, Browse modal, and 3D Gallery hotkeys)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isEditableElement(e.target)) return;

      if (activeIndex !== null) {
        if (e.key === "Escape") {
          e.preventDefault();
          closeViewer();
        } else if (e.key === "ArrowLeft") {
          e.preventDefault();
          stepViewer(-1);
        } else if (e.key === "ArrowRight") {
          e.preventDefault();
          stepViewer(1);
        } else if (e.key === "Enter") {
          const activeEl = document.activeElement as HTMLElement | null;
          if (!activeEl || activeEl === viewerRef.current || activeEl === document.body) {
            e.preventDefault();
            const artwork = ARTWORKS[activeIndex];
            if (artwork) {
              router.push(`/studio?artwork=${artwork.id}`);
            }
          }
        }
        return;
      }

      if (browseOpen) {
        if (e.key === "Escape") {
          e.preventDefault();
          setBrowseOpen(false);
        }
        return;
      }

      if (e.key === "Escape" && aboutOpen) {
        e.preventDefault();
        setAboutOpen(false);
        return;
      }

      if (e.key >= "1" && e.key <= "5") {
        const idx = Number(e.key) - 1;
        const target = MODES[idx];
        if (target) {
          e.preventDefault();
          setMode(target.id);
        }
        return;
      }

      if (
        e.key === "ArrowUp" ||
        e.key === "ArrowDown" ||
        e.key === "ArrowLeft" ||
        e.key === "ArrowRight" ||
        e.key === "PageUp" ||
        e.key === "PageDown"
      ) {
        e.preventDefault();
      }

      if (
        (e.key === "Enter" || e.key === " ") &&
        (document.activeElement === document.body || document.activeElement === stageRef.current)
      ) {
        e.preventDefault();
        openMostCenteredCard();
        return;
      }

      pressedKeysRef.current.add(e.key.toLowerCase());
      pressedKeysRef.current.add(e.key);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      pressedKeysRef.current.delete(e.key.toLowerCase());
      pressedKeysRef.current.delete(e.key);
    };

    const onBlur = () => {
      pressedKeysRef.current.clear();
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [activeIndex, browseOpen, aboutOpen, closeViewer, stepViewer, router, openMostCenteredCard]);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      if (cursorRef.current) {
        cursorRef.current.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`;
      }
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    return () => window.removeEventListener("pointermove", onPointerMove);
  }, []);

  // Main 60fps virtualized 3D animation & streaming loop
  useEffect(() => {
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const baseRotSpeed = reduced ? 0 : (AUTO_ROTATE_DEG * Math.PI) / 180;

    animStateRef.current.rotation = layout.initialRotation;
    if (!reduced) {
      animStateRef.current.scroll = -10;
      animStateRef.current.scrollTarget = 0;
      animStateRef.current.spinBoost = 1.4;
    }

    const prevFog: number[] = [];
    const prevVis: { back: boolean[]; front: boolean[] } = { back: [], front: [] };
    const prevOpacity: number[] = [];
    let rafId = 0;
    let lastNow = performance.now();

    const shouldPause = () =>
      document.visibilityState === "hidden" ||
      activeIndexRef.current !== null ||
      browseOpenRef.current;

    const tick = (now: number) => {
      if (shouldPause()) {
        rafId = 0;
        return;
      }

      const dt = Math.min(0.05, (now - lastNow) / 1000);
      lastNow = now;

      const st = animStateRef.current;
      const keys = pressedKeysRef.current;

      if (keys.size > 0) {
        const up = keys.has("ArrowUp") || keys.has("w") || keys.has("PageUp");
        const down = keys.has("ArrowDown") || keys.has("s") || keys.has("PageDown");
        const left = keys.has("ArrowLeft") || keys.has("a");
        const right = keys.has("ArrowRight") || keys.has("d");
        const zoomIn = keys.has("+") || keys.has("=");
        const zoomOut = keys.has("-") || keys.has("_");

        const fastBoost = keys.has("PageUp") || keys.has("PageDown") ? 1.85 : 1;
        const isOrbitDominant = modeWeightsRef.current[1] > 0.5;

        if (down) {
          if (isOrbitDominant) {
            st.orbitZoomTarget = clamp(
              st.orbitZoomTarget + 0.9 * dt * fastBoost,
              ORBIT_ZOOM_MIN,
              ORBIT_ZOOM_MAX
            );
          } else {
            st.scrollTarget -= 5.8 * dt * fastBoost;
          }
          st.spinBoost = clamp(st.spinBoost + 1.8 * dt, -2.4, 2.4);
        }
        if (up) {
          if (isOrbitDominant) {
            st.orbitZoomTarget = clamp(
              st.orbitZoomTarget - 0.9 * dt * fastBoost,
              ORBIT_ZOOM_MIN,
              ORBIT_ZOOM_MAX
            );
          } else {
            st.scrollTarget += 5.8 * dt * fastBoost;
          }
          st.spinBoost = clamp(st.spinBoost - 1.8 * dt, -2.4, 2.4);
        }
        if (right) {
          st.rotation += 1.45 * dt;
          st.spinBoost = clamp(st.spinBoost + 2.2 * dt, -2.6, 2.6);
        }
        if (left) {
          st.rotation -= 1.45 * dt;
          st.spinBoost = clamp(st.spinBoost - 2.2 * dt, -2.6, 2.6);
        }
        if (zoomIn) {
          if (isOrbitDominant) {
            st.orbitZoomTarget = clamp(
              st.orbitZoomTarget + 0.85 * dt,
              ORBIT_ZOOM_MIN,
              ORBIT_ZOOM_MAX
            );
          } else {
            st.zoomOffsetTarget = clamp(
              st.zoomOffsetTarget + 0.65 * dt,
              GENERIC_ZOOM_MIN,
              GENERIC_ZOOM_MAX
            );
          }
        }
        if (zoomOut) {
          if (isOrbitDominant) {
            st.orbitZoomTarget = clamp(
              st.orbitZoomTarget - 0.85 * dt,
              ORBIT_ZOOM_MIN,
              ORBIT_ZOOM_MAX
            );
          } else {
            st.zoomOffsetTarget = clamp(
              st.zoomOffsetTarget - 0.65 * dt,
              GENERIC_ZOOM_MIN,
              GENERIC_ZOOM_MAX
            );
          }
        }
      }

      const scrollEase = 1 - Math.exp(-10 * dt);
      const dScroll = (st.scrollTarget - st.scroll) * scrollEase;
      const parallaxEase = 1 - Math.exp(-4 * dt);

      st.parallaxX += (st.pointerX * PARALLAX_STRENGTH - st.parallaxX) * parallaxEase;
      st.parallaxY += (st.pointerY * PARALLAX_STRENGTH - st.parallaxY) * parallaxEase;

      const origin = `calc(50% + ${(-st.parallaxX * PARALLAX_ORIGIN.x).toFixed(2)}px) calc(50% + ${(-st.parallaxY * PARALLAX_ORIGIN.y).toFixed(2)}px)`;
      layerRefs.current.forEach((layerEl) => {
        if (layerEl) layerEl.style.perspectiveOrigin = origin;
      });

      if (titleWrapRef.current) {
        titleWrapRef.current.style.transform = `translate3d(${(st.parallaxX * PARALLAX_TITLE).toFixed(2)}px, ${(st.parallaxY * PARALLAX_TITLE).toFixed(2)}px, 0)`;
      }

      const targetSpeed = st.hoveredCard ? HOVER_SLOWDOWN : 1;
      st.speedFactor += (targetSpeed - st.speedFactor) * (1 - Math.exp(-2.5 * dt));
      st.rotation += (baseRotSpeed + st.spinBoost) * st.speedFactor * dt;
      st.scroll += dScroll;
      st.orbitZoom += (st.orbitZoomTarget - st.orbitZoom) * (1 - Math.exp(-5 * dt));
      st.zoomOffset += (st.zoomOffsetTarget - st.zoomOffset) * (1 - Math.exp(-5 * dt));
      st.spinBoost *= Math.pow(0.92, dt * 60);

      const targetIdx = targetModeIdxRef.current;
      const weights = modeWeightsRef.current;
      const blendRate = 1 - Math.exp(-3.8 * dt);
      let weightSum = 0;
      for (let i = 0; i < MODES.length; i++) {
        const target = i === targetIdx ? 1 : 0;
        weights[i] += (target - weights[i]) * blendRate;
        if (Math.abs(target - weights[i]) < 0.0008) weights[i] = target;
        weightSum += weights[i];
      }
      if (weightSum > 0) {
        for (let i = 0; i < MODES.length; i++) weights[i] /= weightSum;
      }

      const camTransform = `translate3d(${(-st.parallaxX * PARALLAX_CAMERA).toFixed(2)}px, ${(-st.parallaxY * PARALLAX_CAMERA).toFixed(2)}px, 0)`;
      for (let r = 0; r < layout.rings; r++) {
        const backRing = ringRefs.current[r];
        const frontRing = ringRefs.current[layout.rings + r];
        if (backRing) backRing.style.transform = camTransform;
        if (frontRing) frontRing.style.transform = camTransform;
      }

      const orbitWeight = weights[1];
      const orbitFade =
        1 -
        clamp(
          (st.orbitZoom - ORBIT_ZOOM_DEFAULT) / (ORBIT_ZOOM_MAX * 0.6 - ORBIT_ZOOM_DEFAULT),
          0,
          1
        ) *
          orbitWeight;

      layout.cards.forEach((card, idx) => {
        const pos = computeBlendedPos(card);

        // Recycle slot smoothly across all 222 artworks when wrapping off-screen / behind apex
        if (pos.dominantEpoch !== slotEpochRef.current[idx]) {
          slotEpochRef.current[idx] = pos.dominantEpoch;
          const seqIdx = wrapMod(
            idx + pos.dominantEpoch * layout.totalCards,
            INTERLEAVED_SEQUENCE.length
          );
          const nextSourceIdx = INTERLEAVED_SEQUENCE[seqIdx];
          if (nextSourceIdx !== slotSourceIndexRef.current[idx]) {
            slotSourceIndexRef.current[idx] = nextSourceIdx;
            const art = ARTWORKS[nextSourceIdx];
            if (art) {
              const backEl = cardRefs.current.back[idx];
              const frontEl = cardRefs.current.front[idx];
              if (backEl) backEl.setAttribute("data-source-index", String(nextSourceIdx));
              if (frontEl) {
                frontEl.setAttribute("data-source-index", String(nextSourceIdx));
                frontEl.setAttribute("aria-label", `View QR code: ${art.title}`);
              }
              const backImg = imgRefs.current.back[idx];
              const frontImg = imgRefs.current.front[idx];
              if (backImg) backImg.src = art.imageSrc;
              if (frontImg) {
                frontImg.src = art.imageSrc;
                frontImg.alt = `QR code: ${art.title}`;
              }
            }
          }
        }

        const isFront = pos.depth >= 0;
        const distUnits = (layout.perspective - pos.z) / layout.unit;
        const baseOpacity = clamp((distUnits - 1.2) / 2.3, 0, 1) * pos.extraOpacity;
        const opacity = Math.round(baseOpacity * 20) / 20;

        for (const layer of ["back", "front"] as const) {
          const el = cardRefs.current[layer][idx];
          if (!el) continue;
          const resMult = layer === "front" ? FRONT_RES_MULT : 1;
          const cardScale = pos.scale / resMult;
          el.style.transform = `translate3d(${pos.x.toFixed(2)}px, ${pos.y.toFixed(2)}px, ${pos.z.toFixed(2)}px) scale(${cardScale.toFixed(4)})`;

          if (prevOpacity[idx] !== opacity) {
            el.style.opacity = String(opacity);
          }
          const visible = (layer === "front") === isFront && opacity > 0;
          if (prevVis[layer][idx] !== visible) {
            prevVis[layer][idx] = visible;
            el.style.visibility = visible ? "visible" : "hidden";
          }
        }
        prevOpacity[idx] = opacity;

        const norm = clamp((1 - pos.depth / pos.reach) / 2, 0, 1);
        const fog = Math.round(DEPTH_FOG * orbitFade * Math.pow(norm, 1.5) * 12) / 12;
        if (prevFog[idx] !== fog) {
          prevFog[idx] = fog;
          cardRefs.current.back[idx]?.style.setProperty("--fog", String(fog));
          cardRefs.current.front[idx]?.style.setProperty("--fog", String(fog));
        }
      });

      rafId = requestAnimationFrame(tick);
    };

    const resume = () => {
      if (rafId === 0 && !shouldPause()) {
        lastNow = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };

    resumeRafRef.current = resume;
    document.addEventListener("visibilitychange", resume);
    rafId = requestAnimationFrame(tick);

    return () => {
      resumeRafRef.current = null;
      document.removeEventListener("visibilitychange", resume);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [layout, computeBlendedPos]);

  useEffect(() => {
    const applyDelta = (deltaY: number, deltaX = 0) => {
      if (activeIndex !== null || browseOpen) return;
      const st = animStateRef.current;
      const isOrbitDominant = targetModeIdxRef.current === 1;
      if (isOrbitDominant) {
        st.orbitZoomTarget = clamp(
          st.orbitZoomTarget + (deltaY + deltaX) * 0.0011,
          ORBIT_ZOOM_MIN,
          ORBIT_ZOOM_MAX
        );
      } else {
        st.scrollTarget -= (deltaY + deltaX) * 0.0048;
      }
      st.spinBoost = clamp(st.spinBoost + (deltaY + deltaX) * 0.0036, -2.4, 2.4);
    };

    const onWheel = (e: WheelEvent) => {
      if (activeIndex !== null || browseOpen) return;
      e.preventDefault();
      applyDelta(e.deltaY, e.deltaX);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (activeIndex !== null || browseOpen) return;
      animStateRef.current.touchY = e.touches[0]?.clientY ?? null;
      animStateRef.current.touchX = e.touches[0]?.clientX ?? null;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (activeIndex !== null || browseOpen) return;
      const t = e.touches[0];
      if (t && animStateRef.current.touchY !== null && animStateRef.current.touchX !== null) {
        if (e.cancelable) e.preventDefault();
        const dy = (animStateRef.current.touchY - t.clientY) * 2.2;
        const dx = (animStateRef.current.touchX - t.clientX) * 1.4;
        applyDelta(dy, dx);
        animStateRef.current.touchY = t.clientY;
        animStateRef.current.touchX = t.clientX;
      }
    };

    const onTouchEnd = () => {
      animStateRef.current.touchY = null;
      animStateRef.current.touchX = null;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== "touch") {
        animStateRef.current.pointerX = (e.clientX / window.innerWidth) * 2 - 1;
        animStateRef.current.pointerY = (e.clientY / window.innerHeight) * 2 - 1;
      }
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("touchend", onTouchEnd);

    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
    };
  }, [activeIndex, browseOpen]);

  const activeArtwork: ArtworkItem | null = activeIndex !== null ? ARTWORKS[activeIndex] : null;
  const isMobile = viewport.width <= 809.98;
  const cardPx = layout.cardSize * layout.unit;

  const modeSwitcher = (
    <div className="mode-switcher" role="group" aria-label="Gallery 3D formation">
      {MODES.map((m) => (
        <button
          key={m.id}
          type="button"
          className="mode-switcher-btn"
          aria-pressed={mode === m.id}
          onClick={() => setMode(m.id)}
        >
          {m.label}
        </button>
      ))}
    </div>
  );

  const renderLayer = (layer: "back" | "front") => {
    const resMult = layer === "front" ? FRONT_RES_MULT : 1;
    const size = cardPx * resMult;

    return (
      <div
        ref={(el) => {
          layerRefs.current[layer === "front" ? 1 : 0] = el;
        }}
        aria-hidden={layer === "back" || undefined}
        style={{
          position: "absolute",
          inset: 0,
          zIndex: layer === "front" ? 3 : 1,
          perspective: `${layout.perspective}px`,
          overflow: "hidden",
          pointerEvents: "none",
        }}
      >
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: "50%",
            width: 0,
            height: 0,
            transformStyle: "preserve-3d",
          }}
        >
          {layout.ringBaseY.map((_, rIdx) => (
            <div
              key={`${layer}-ring-${rIdx}`}
              ref={(el) => {
                ringRefs.current[(layer === "front" ? layout.rings : 0) + rIdx] = el;
              }}
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                transformStyle: "preserve-3d",
              }}
            >
              {layout.cards.map((card, cIdx) => {
                if (card.row !== rIdx) return null;
                const artwork = ARTWORKS[card.initialSourceIndex];
                const isPriority = cIdx < 16;
                return (
                  <div
                    key={`${layer}-card-${cIdx}`}
                    ref={(el) => {
                      cardRefs.current[layer][cIdx] = el;
                    }}
                    data-source-index={card.initialSourceIndex}
                    role={layer === "front" ? "button" : undefined}
                    tabIndex={layer === "front" ? 0 : undefined}
                    aria-label={layer === "front" ? `View QR code: ${artwork.title}` : undefined}
                    onPointerEnter={(e) => {
                      const target = e.currentTarget;
                      if (
                        animStateRef.current.hoveredCard &&
                        animStateRef.current.hoveredCard !== target
                      ) {
                        animStateRef.current.hoveredCard.style.setProperty("--hover", "1");
                      }
                      animStateRef.current.hoveredCard = target;
                      target.style.setProperty("--hover", String(HOVER_SCALE));
                      setCursorVisible(true);
                    }}
                    onPointerLeave={(e) => {
                      const target = e.currentTarget;
                      target.style.setProperty("--hover", "1");
                      if (animStateRef.current.hoveredCard === target) {
                        animStateRef.current.hoveredCard = null;
                      }
                      setCursorVisible(false);
                    }}
                    onClick={(e) => {
                      setCursorVisible(false);
                      const liveIdx = Number(
                        e.currentTarget.getAttribute("data-source-index") ?? card.initialSourceIndex
                      );
                      setActiveIndex(liveIdx);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        e.stopPropagation();
                        const liveIdx = Number(
                          e.currentTarget.getAttribute("data-source-index") ??
                            card.initialSourceIndex
                        );
                        setActiveIndex(liveIdx);
                      }
                    }}
                    style={{
                      position: "absolute",
                      left: -size / 2,
                      top: -size / 2,
                      width: size,
                      height: size,
                      transformStyle: "preserve-3d",
                      transition: "opacity 0.3s linear",
                      pointerEvents: "auto",
                      willChange: "transform, opacity",
                      contain: "layout style",
                    }}
                  >
                    <div
                      className="qr-gallery-float"
                      style={
                        {
                          position: "absolute",
                          inset: 0,
                          transformStyle: "preserve-3d",
                          "--float-amp": `${(size * 0.024).toFixed(2)}px`,
                          "--float-tilt": `${card.floatTilt.toFixed(2)}deg`,
                          animation: `qrGalleryFloat ${card.floatDuration.toFixed(2)}s ease-in-out ${(-card.floatDelay).toFixed(2)}s infinite`,
                        } as React.CSSProperties
                      }
                    >
                      <div
                        style={{
                          position: "absolute",
                          inset: 0,
                          borderRadius: `${CORNER_RADIUS * resMult}px`,
                          overflow: "hidden",
                          background: "#fff",
                          boxShadow: `0 ${6 * resMult}px ${22 * resMult}px rgba(17, 17, 17, 0.16)`,
                          transform: "scale(var(--hover, 1))",
                          transition: "transform 0.9s var(--ease)",
                        }}
                      >
                        <img
                          ref={(el) => {
                            imgRefs.current[layer][cIdx] = el;
                          }}
                          src={artwork.imageSrc}
                          alt={layer === "front" ? `QR code: ${artwork.title}` : ""}
                          draggable={false}
                          loading="eager"
                          fetchPriority={isPriority ? "high" : "low"}
                          decoding="async"
                          style={{
                            width: "100%",
                            height: "100%",
                            objectFit: "cover",
                            display: "block",
                            pointerEvents: "none",
                            userSelect: "none",
                          }}
                        />
                        <div
                          style={{
                            position: "absolute",
                            inset: 0,
                            background: "var(--lilac)",
                            opacity: "var(--fog, 0)",
                            transition: "opacity 0.9s linear",
                            pointerEvents: "none",
                          }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="page-home">
      <Backdrop />

      <header className="top-bar">
        <Link href="/" className="mono" style={{ textTransform: "uppercase", fontWeight: 600 }}>
          <span className="link-text">QR CODES</span>
        </Link>

        {!isMobile && modeSwitcher}

        <Link
          href="/studio"
          className="mono"
          style={{
            background: "var(--ink)",
            color: "var(--bone)",
            borderRadius: "999px",
            height: "36px",
            padding: "0 18px",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            fontWeight: 600,
            transition: "background-color 0.2s",
          }}
        >
          Make your own
        </Link>
      </header>

      <main className="gallery">
        <div
          ref={stageRef}
          tabIndex={0}
          aria-label="3D QR code gallery. Scroll or use arrow keys to explore, and press 1 to 5 to switch formations."
          className="qr-gallery"
          style={{
            position: "relative",
            width: "100%",
            height: "100svh",
            overflow: "hidden",
            isolation: "isolate",
            zIndex: 1,
            touchAction: "none",
            userSelect: "none",
            animation: "qrGalleryIntro 1.4s var(--ease) both",
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              stageRef.current?.focus({ preventScroll: true });
            }
          }}
          onPointerLeave={() => {
            animStateRef.current.hoveredCard?.style.setProperty("--hover", "1");
            animStateRef.current.hoveredCard = null;
            setCursorVisible(false);
          }}
        >
          {renderLayer("back")}

          <div
            ref={titleWrapRef}
            style={{
              position: "absolute",
              inset: 0,
              zIndex: 2,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              pointerEvents: "none",
              padding: "0 var(--gutter)",
              textAlign: "center",
            }}
          >
            <h1
              className="title"
              style={{
                color: "var(--ink)",
                maxWidth: "820px",
              }}
            >
              Turn your QR code into art.
            </h1>
          </div>

          {renderLayer("front")}
        </div>
      </main>

      <footer className="bottom-bar">
        <div className="browse-slot">
          <button
            type="button"
            className="browse-trigger mono"
            onClick={() => setBrowseOpen(true)}
            aria-expanded={browseOpen}
          >
            ALL {TOTAL_ARTWORKS}
          </button>
        </div>

        <div className="scroll-hint">
          {isMobile ? (
            modeSwitcher
          ) : (
            <p className="mono" style={{ color: "var(--ink)", textTransform: "uppercase" }}>
              Scroll or use arrow keys to explore QR codes
            </p>
          )}
        </div>

        <div className="about-slot">
          <div className="about">
            {aboutOpen && (
              <div
                className="about-panel"
                role="dialog"
                aria-label="About QR Codes"
                style={{
                  background: "#141416",
                  color: "var(--bone)",
                  borderRadius: "var(--r-md)",
                  padding: "16px",
                  boxShadow: "0 18px 48px rgba(17, 17, 17, 0.25)",
                  animation: "viewerRise 0.35s var(--ease) both",
                }}
              >
                <div
                  className="mono"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    marginBottom: "12px",
                    color: "#a7a4b0",
                  }}
                >
                  <span>About QR Codes</span>
                  <button
                    type="button"
                    onClick={() => setAboutOpen(false)}
                    style={{ color: "var(--bone)" }}
                  >
                    Close ×
                  </button>
                </div>
                <p style={{ fontSize: "14px", lineHeight: 1.5, marginBottom: "10px" }}>
                  Bring QR codes to life: move beyond plain black-and-white squares.
                </p>
                <p style={{ fontSize: "14px", lineHeight: 1.5, color: "#d5d1dc" }}>
                  Every QR code here is scannable and blends artwork directly into the code. Click
                  any design to preview or customize it in QR Studio.
                </p>
              </div>
            )}
            <div
              style={{
                display: "flex",
                width: isMobile ? "100%" : "auto",
                alignItems: "center",
                justifyContent: isMobile ? "space-between" : "flex-end",
              }}
            >
              {isMobile && (
                <button
                  type="button"
                  className="browse-trigger mono"
                  onClick={() => setBrowseOpen(true)}
                  aria-expanded={browseOpen}
                >
                  ALL {TOTAL_ARTWORKS}
                </button>
              )}
              <button
                type="button"
                className="mono"
                onClick={() => setAboutOpen((v) => !v)}
                aria-expanded={aboutOpen}
                style={{ textTransform: "uppercase", zIndex: 2 }}
              >
                <span className="link-text">ABOUT</span>
              </button>
            </div>
          </div>
        </div>
      </footer>

      <div
        ref={cursorRef}
        className={`view-cursor ${cursorVisible && activeIndex === null && !browseOpen ? "on" : ""}`}
        aria-hidden="true"
      >
        <span className="mono">VIEW</span>
      </div>

      {browseOpen && (
        <div
          ref={browseRef}
          tabIndex={-1}
          className="browse-modal"
          role="dialog"
          aria-modal="true"
          aria-label={`All ${TOTAL_ARTWORKS} QR codes`}
        >
          <div className="browse-header">
            <p className="mono" style={{ fontWeight: 600, color: "var(--ink)" }}>
              ALL {TOTAL_ARTWORKS} QR CODES
            </p>
            <button
              type="button"
              className="mono"
              onClick={() => setBrowseOpen(false)}
              style={{ fontWeight: 600, color: "var(--ink)" }}
            >
              <span className="link-text">CLOSE ×</span>
            </button>
          </div>
          <div className="browse-scroll">
            <div className="browse-grid">
              {ARTWORKS.map((item, idx) => (
                <div
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  className="browse-card"
                  onClick={() => setActiveIndex(idx)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setActiveIndex(idx);
                    }
                  }}
                >
                  <span className="browse-card-thumb">
                    <img
                      src={item.imageSrc}
                      alt={`QR code: ${item.title}`}
                      loading={idx < 24 ? "eager" : "lazy"}
                      decoding="async"
                    />
                  </span>
                  <div className="browse-card-meta">
                    <span className="browse-card-title" title={item.title}>
                      {String(item.id).padStart(2, "0")} · {item.title}
                    </span>
                    <Link
                      href={`/studio?artwork=${item.id}`}
                      className="browse-card-edit"
                      onClick={(e) => e.stopPropagation()}
                    >
                      Edit
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeArtwork && (
        <div
          ref={viewerRef}
          tabIndex={-1}
          className={`viewer ${closingViewer ? "closing" : ""}`}
          role="dialog"
          aria-modal="true"
          aria-label={activeArtwork.title}
          onClick={(e) => {
            if (e.target === e.currentTarget) closeViewer();
          }}
        >
          <p className="viewer-count mono">
            {String(activeArtwork.id).padStart(2, "0")} / {String(TOTAL_ARTWORKS).padStart(2, "0")}
          </p>

          <button type="button" className="viewer-close mono" onClick={closeViewer}>
            <span className="link-text">CLOSE ×</span>
          </button>

          <div className="viewer-body">
            <div className="viewer-image">
              <img
                src={activeArtwork.imageSrc}
                alt={`QR code: ${activeArtwork.title}`}
              />
            </div>

            <div className="viewer-meta">
              <p className="viewer-title">{activeArtwork.title}</p>
            </div>

            <div className="viewer-actions">
              <button
                type="button"
                className="viewer-step mono"
                onClick={() => stepViewer(-1)}
              >
                <span className="link-text">← PREV</span>
              </button>

              <Link href={`/studio?artwork=${activeArtwork.id}`} className="viewer-cta mono">
                Edit this
              </Link>

              <button
                type="button"
                className="viewer-step mono"
                onClick={() => stepViewer(1)}
              >
                <span className="link-text">NEXT →</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
