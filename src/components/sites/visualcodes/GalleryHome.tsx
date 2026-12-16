"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ARTWORKS, type ArtworkItem } from "@/data/visualcodes/artworks";
import { Backdrop } from "./Backdrop";

type GalleryMode = "spiral" | "orbit";

const RINGS = 5;
const PER_RING = 12;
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
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const FRONT_RES_MULT = 2;
const HOVER_SLOWDOWN = 0.35;
const HOVER_SCALE = 1.06;
const CORNER_RADIUS = 8;
const PARALLAX_ORIGIN = { x: 90, y: 60 };
const PARALLAX_CAMERA = 18;
const PARALLAX_TITLE = 6;
const DEPTH_JITTER = 0.4;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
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

function getResponsiveConfig(width: number) {
  if (width < 640) {
    return { fov: 70, cameraDistance: 7.5, ringRadius: 4.5, rowSpacing: 5.5, cardSize: 1.15 };
  }
  if (width < 1024) {
    return { fov: 60, cameraDistance: 11, ringRadius: 6.5, rowSpacing: 5, cardSize: 1.5 };
  }
  return { fov: 50, cameraDistance: 13, ringRadius: 7.8, rowSpacing: 7, cardSize: 1.7 };
}

interface GalleryCard {
  row: number;
  slot: number;
  globeY: number;
  globeRadius: number;
  globeAngle: number;
  spiralAngle: number;
  spiralOffsetY: number;
  sourceIndex: number;
  depth: number;
  floatDuration: number;
  floatDelay: number;
  floatTilt: number;
}

export function GalleryHome() {
  const [mode, setMode] = useState<GalleryMode>("spiral");
  const [aboutOpen, setAboutOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [closingViewer, setClosingViewer] = useState(false);
  const [viewport, setViewport] = useState({ width: 1440, height: 900 });
  const [cursorVisible, setCursorVisible] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const layerRefs = useRef<(HTMLDivElement | null)[]>([]);
  const ringRefs = useRef<(HTMLDivElement | null)[]>([]);
  const cardRefs = useRef<{ back: (HTMLDivElement | null)[]; front: (HTMLDivElement | null)[] }>({
    back: [],
    front: [],
  });
  const titleWrapRef = useRef<HTMLDivElement | null>(null);
  const cursorRef = useRef<HTMLDivElement | null>(null);

  const modeRef = useRef<number>(1);
  const targetModeRef = useRef<number>(1);

  useEffect(() => {
    targetModeRef.current = mode === "spiral" ? 1 : 0;
  }, [mode]);

  const animStateRef = useRef({
    rotation: 0,
    spinBoost: 0,
    scroll: 0,
    scrollTarget: 0,
    zoom: ORBIT_ZOOM_DEFAULT,
    zoomTarget: ORBIT_ZOOM_DEFAULT,
    speedFactor: 1,
    pointerX: 0,
    pointerY: 0,
    parallaxX: 0,
    parallaxY: 0,
    hoveredCard: null as HTMLDivElement | null,
    touchY: null as number | null,
  });

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      if (w > 0 && h > 0) {
        setViewport((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const layout = useMemo(() => {
    const cfg = getResponsiveConfig(viewport.width);
    const perspective = viewport.height / 2 / Math.tan((cfg.fov * Math.PI) / 360);
    const unit = perspective / cfg.cameraDistance;
    const cardSize = cfg.cardSize * Math.min(1.3, Math.max(0.6, ITEM_SIZE / 100));
    const ringRadius = cfg.ringRadius;
    const spiralRadius = ringRadius * SPIRAL_RADIUS_FACTOR;
    const orbitRadius = ringRadius * ORBIT_RADIUS_FACTOR;
    const totalHeight = RINGS * cfg.rowSpacing;
    const ringBaseY = Array.from({ length: RINGS }, (_, i) => (i - 2) * cfg.rowSpacing);

    const rng = createRng(7919);
    const shuffled = Array.from({ length: ARTWORKS.length }, (_, i) => i);
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    const cards: GalleryCard[] = [];
    for (let r = 0; r < RINGS; r++) {
      for (let s = 0; s < PER_RING; s++) {
        const crng = createRng(r * 131 + s * 977 + 5);
        const idx = r * PER_RING + s;
        const globeY = 1 - (2 * (idx + 0.5)) / (RINGS * PER_RING);
        cards.push({
          row: r,
          slot: s,
          globeY,
          globeRadius: Math.sqrt(Math.max(0, 1 - globeY * globeY)),
          globeAngle: idx * GOLDEN_ANGLE,
          spiralAngle: (s / PER_RING) * Math.PI * 2,
          spiralOffsetY: (s / PER_RING - 0.5) * cfg.rowSpacing,
          sourceIndex: shuffled[idx % ARTWORKS.length],
          depth: (crng() * 2 - 1) * DEPTH_JITTER * cardSize * (FLOAT_PCT / 100),
          floatDuration: 6 + crng() * 4,
          floatDelay: crng() * 10,
          floatTilt: (crng() < 0.5 ? -1 : 1) * (0.6 + crng() * 0.9),
        });
      }
    }

    return {
      cfg,
      perspective,
      unit,
      cardSize,
      ringRadius,
      spiralRadius,
      orbitRadius,
      totalHeight,
      ringBaseY,
      cards,
      initialRotation: Math.PI / PER_RING,
    };
  }, [viewport.width, viewport.height]);

  const computeCardPos = useCallback(
    (card: GalleryCard, rot: number, blend = modeRef.current) => {
      const sAngle = card.spiralAngle + rot;
      const sRad = (layout.spiralRadius + card.depth) * layout.unit;
      const gAngle = card.globeAngle + rot;
      const gRad = (layout.orbitRadius + card.depth) * layout.unit;

      const x = lerp(Math.sin(gAngle) * card.globeRadius * gRad, Math.sin(sAngle) * sRad, blend);
      const y = lerp(-card.globeY * gRad, -card.spiralOffsetY * layout.unit, blend);
      const depth = lerp(Math.cos(gAngle) * card.globeRadius * gRad, Math.cos(sAngle) * sRad, blend);
      const z = depth + animStateRef.current.zoom * layout.perspective * (1 - blend);
      const reach = lerp(gRad, sRad, blend);

      return { x, y, z, depth, reach };
    },
    [layout]
  );

  const formatCardTransform = useCallback(
    (card: GalleryCard, layer: "back" | "front", rot: number, blend = modeRef.current) => {
      const p = computeCardPos(card, rot, blend);
      const resMult = layer === "front" ? FRONT_RES_MULT : 1;
      const scale = lerp(1, SPIRAL_SCALE, blend) / resMult;
      return `translate3d(${p.x.toFixed(2)}px, ${p.y.toFixed(2)}px, ${p.z.toFixed(2)}px) scale(${scale.toFixed(4)})`;
    },
    [computeCardPos]
  );

  const computeFog = useCallback(
    (card: GalleryCard, rot: number) => {
      const { depth, reach } = computeCardPos(card, rot);
      const norm = Math.min(1, Math.max(0, (1 - depth / reach) / 2));
      const orbitFade =
        1 -
        Math.min(
          1,
          Math.max(0, (animStateRef.current.zoom - ORBIT_ZOOM_DEFAULT) / (ORBIT_ZOOM_MAX * 0.6 - ORBIT_ZOOM_DEFAULT))
        ) *
          (1 - modeRef.current);
      return Math.round(DEPTH_FOG * orbitFade * Math.pow(norm, 1.5) * 12) / 12;
    },
    [computeCardPos]
  );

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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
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
        }
        return;
      }
      if (e.key === "Escape" && aboutOpen) {
        setAboutOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeIndex, aboutOpen, closeViewer, stepViewer]);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      if (cursorRef.current) {
        cursorRef.current.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`;
      }
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    return () => window.removeEventListener("pointermove", onPointerMove);
  }, []);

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

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastNow) / 1000);
      lastNow = now;

      const st = animStateRef.current;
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
      st.zoom += (st.zoomTarget - st.zoom) * (1 - Math.exp(-4 * dt));
      st.spinBoost *= Math.pow(0.92, dt * 60);

      const ringYs = layout.ringBaseY.map(
        (by) => wrapMod(by + st.scroll + layout.totalHeight / 2, layout.totalHeight) - layout.totalHeight / 2
      );
      for (let r = 0; r < RINGS; r++) {
        const yTransform = `translate3d(${(-st.parallaxX * PARALLAX_CAMERA).toFixed(2)}px, ${(ringYs[r] * modeRef.current * layout.unit - st.parallaxY * PARALLAX_CAMERA).toFixed(2)}px, 0)`;
        const backRing = ringRefs.current[r];
        const frontRing = ringRefs.current[RINGS + r];
        if (backRing) backRing.style.transform = yTransform;
        if (frontRing) frontRing.style.transform = yTransform;
      }

      const targetBlend = targetModeRef.current;
      if (modeRef.current !== targetBlend) {
        const nextBlend = modeRef.current + (targetBlend - modeRef.current) * (1 - Math.exp(-3.2 * dt));
        modeRef.current = Math.abs(nextBlend - targetBlend) < 0.001 ? targetBlend : nextBlend;
      }

      layout.cards.forEach((card, idx) => {
        const pos = computeCardPos(card, st.rotation);
        const isFront = pos.depth >= 0;
        const distUnits = (layout.perspective - pos.z) / layout.unit;
        const opacity = Math.round(Math.min(1, Math.max(0, (distUnits - 1.2) / 2.3)) * 20) / 20;

        for (const layer of ["back", "front"] as const) {
          const el = cardRefs.current[layer][idx];
          if (!el) continue;
          el.style.transform = formatCardTransform(card, layer, st.rotation, modeRef.current);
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

        const fog = computeFog(card, st.rotation);
        if (prevFog[idx] !== fog) {
          prevFog[idx] = fog;
          cardRefs.current.back[idx]?.style.setProperty("--fog", String(fog));
          cardRefs.current.front[idx]?.style.setProperty("--fog", String(fog));
        }
      });

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [layout, computeCardPos, formatCardTransform, computeFog]);

  useEffect(() => {
    const applyDelta = (delta: number) => {
      if (activeIndex !== null) return;
      const st = animStateRef.current;
      if (targetModeRef.current === 0) {
        st.zoomTarget = Math.max(ORBIT_ZOOM_MIN, Math.min(ORBIT_ZOOM_MAX, st.zoomTarget + delta * 0.0011));
      } else {
        st.scrollTarget -= delta * 0.0048;
      }
      st.spinBoost = Math.max(-2, Math.min(2, st.spinBoost + delta * 0.0036));
    };

    const onWheel = (e: WheelEvent) => {
      if (activeIndex !== null) return;
      e.preventDefault();
      applyDelta(e.deltaY + e.deltaX);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (activeIndex !== null) return;
      animStateRef.current.touchY = e.touches[0]?.clientY ?? null;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (activeIndex !== null) return;
      const t = e.touches[0];
      if (t && animStateRef.current.touchY !== null) {
        if (e.cancelable) e.preventDefault();
        applyDelta((animStateRef.current.touchY - t.clientY) * 2.2);
        animStateRef.current.touchY = t.clientY;
      }
    };

    const onTouchEnd = () => {
      animStateRef.current.touchY = null;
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
  }, [activeIndex]);

  const activeArtwork: ArtworkItem | null = activeIndex !== null ? ARTWORKS[activeIndex] : null;
  const isMobile = viewport.width <= 809.98;
  const cardPx = layout.cardSize * layout.unit;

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
                ringRefs.current[(layer === "front" ? RINGS : 0) + rIdx] = el;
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
                const artwork = ARTWORKS[card.sourceIndex];
                return (
                  <div
                    key={`${layer}-card-${cIdx}`}
                    ref={(el) => {
                      cardRefs.current[layer][cIdx] = el;
                    }}
                    data-source-index={card.sourceIndex}
                    role={layer === "front" ? "button" : undefined}
                    tabIndex={layer === "front" ? 0 : undefined}
                    aria-label={layer === "front" ? `View ${artwork.title}` : undefined}
                    onPointerEnter={(e) => {
                      const target = e.currentTarget;
                      if (animStateRef.current.hoveredCard && animStateRef.current.hoveredCard !== target) {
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
                    onClick={() => {
                      setCursorVisible(false);
                      setActiveIndex(card.sourceIndex);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setActiveIndex(card.sourceIndex);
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
                          src={artwork.imageSrc}
                          alt={layer === "front" ? `Visual QR code: ${artwork.title}` : ""}
                          draggable={false}
                          loading="eager"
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
        <Link href="/" className="mono" style={{ textTransform: "uppercase" }}>
          <span className="link-text">VISUAL QR CODES</span>
        </Link>

        {!isMobile && (
          <div
            className="mono"
            style={{
              display: "flex",
              alignItems: "center",
              gap: "24px",
              textTransform: "uppercase",
            }}
          >
            <button
              type="button"
              onClick={() => setMode("spiral")}
              aria-pressed={mode === "spiral"}
              style={{
                color: mode === "spiral" ? "var(--ink)" : "var(--muted)",
                textDecoration: mode === "spiral" ? "underline" : "none",
                textUnderlineOffset: "4px",
              }}
            >
              <span className="link-text">SPIRAL</span>
            </button>
            <button
              type="button"
              onClick={() => setMode("orbit")}
              aria-pressed={mode === "orbit"}
              style={{
                color: mode === "orbit" ? "var(--ink)" : "var(--muted)",
                textDecoration: mode === "orbit" ? "underline" : "none",
                textUnderlineOffset: "4px",
              }}
            >
              <span className="link-text">ORBIT</span>
            </button>
          </div>
        )}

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
            textTransform: "uppercase",
            transition: "background-color 0.2s",
          }}
        >
          MAKE YOURS
        </Link>
      </header>

      <main className="gallery">
        <div
          ref={stageRef}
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
        <div className="credit-links">
          <Link href="/credits" className="mono" style={{ textTransform: "uppercase" }}>
            <span className="link-text">CREDITS</span>
          </Link>
        </div>

        <div className="scroll-hint">
          {isMobile ? (
            <div
              className="mono"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "16px",
                textTransform: "uppercase",
                visibility: "visible",
              }}
            >
              <button
                type="button"
                onClick={() => setMode("spiral")}
                aria-pressed={mode === "spiral"}
                style={{
                  color: mode === "spiral" ? "var(--ink)" : "var(--muted)",
                  textDecoration: mode === "spiral" ? "underline" : "none",
                  textUnderlineOffset: "4px",
                }}
              >
                SPIRAL
              </button>
              <button
                type="button"
                onClick={() => setMode("orbit")}
                aria-pressed={mode === "orbit"}
                style={{
                  color: mode === "orbit" ? "var(--ink)" : "var(--muted)",
                  textDecoration: mode === "orbit" ? "underline" : "none",
                  textUnderlineOffset: "4px",
                }}
              >
                ORBIT
              </button>
            </div>
          ) : (
            <p className="mono" style={{ color: "var(--ink)", textTransform: "uppercase" }}>
              SCROLL TO EXPLORE
            </p>
          )}
        </div>

        <div className="about-slot">
          <div className="about">
            {aboutOpen && (
              <div
                className="about-panel"
                role="dialog"
                aria-label="About the project"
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
                  <span>About — the project</span>
                  <button
                    type="button"
                    onClick={() => setAboutOpen(false)}
                    style={{ color: "var(--bone)" }}
                  >
                    Close ×
                  </button>
                </div>
                <p style={{ fontSize: "14px", lineHeight: 1.5, marginBottom: "10px" }}>
                  I wanted to bring QR codes to life: different from the usual black and white
                  squares.
                </p>
                <p style={{ fontSize: "14px", lineHeight: 1.5, color: "#d5d1dc" }}>
                  Every QR code here is scannable, and each one has its own personalised image.
                </p>
              </div>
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
      </footer>

      <div
        ref={cursorRef}
        className={`view-cursor ${cursorVisible && activeIndex === null ? "on" : ""}`}
        aria-hidden="true"
      >
        <span className="mono">VIEW</span>
      </div>

      {activeArtwork && (
        <div
          className={`viewer ${closingViewer ? "closing" : ""}`}
          role="dialog"
          aria-modal="true"
          aria-label={activeArtwork.title}
          onClick={(e) => {
            if (e.target === e.currentTarget) closeViewer();
          }}
        >
          <p className="viewer-count mono">
            {String(activeArtwork.index).padStart(2, "0")} /{" "}
            {String(ARTWORKS.length).padStart(2, "0")}
          </p>

          <button type="button" className="viewer-close mono" onClick={closeViewer}>
            <span className="link-text">CLOSE ×</span>
          </button>

          <div className="viewer-body">
            <div className="viewer-image">
              <img
                src={activeArtwork.imageSrc}
                alt={`Visual QR code: ${activeArtwork.title}`}
              />
            </div>

            <div className="viewer-meta">
              <p className="viewer-title">{activeArtwork.title}</p>
              <p className="viewer-artist mono">
                IMAGE BY{" "}
                <a
                  href={activeArtwork.artistLink}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <span className="link-text">{activeArtwork.artist}</span>
                </a>
              </p>
            </div>

            <div className="viewer-actions">
              <button
                type="button"
                className="viewer-step mono"
                onClick={() => stepViewer(-1)}
              >
                <span className="link-text">← PREV</span>
              </button>

              <Link href="/studio" className="viewer-cta mono">
                MAKE ONE LIKE THIS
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
