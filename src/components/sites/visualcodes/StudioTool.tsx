"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Download, RotateCcw, Upload, X } from "lucide-react";
import { getArtworkById } from "@/data/visualcodes/artworks";
import { Backdrop } from "./Backdrop";
import { FaqAccordion } from "./FaqAccordion";
import { StudioSlider } from "./StudioSlider";
import {
  checkQrReadability,
  createQrMatrix,
  DEFAULT_STUDIO_STATE,
  EXPORT_DIMENSIONS,
  extractArtworkFromGalleryCard,
  renderQrCode,
  type ExportScale,
  type OutputFormat,
  type ReadabilityReport,
  type StudioState,
  type SubjectShape,
} from "./qrRenderer";

type MobileTab = "content" | "image" | "subject";

const SCALE_OPTIONS: ExportScale[] = [1, 2, 4, 6, 8];

export function StudioTool() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const artworkParam = searchParams.get("artwork");

  const [state, setState] = useState<StudioState>(DEFAULT_STUDIO_STATE);
  const [uploadedImage, setUploadedImage] = useState<HTMLImageElement | null>(null);
  const [imageName, setImageName] = useState<string | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [loadedArtworkParam, setLoadedArtworkParam] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [isDraggingSubject, setIsDraggingSubject] = useState(false);
  const [readability, setReadability] = useState<ReadabilityReport>({
    status: "good",
    label: "",
    detail: "",
  });
  const [isDownloading, setIsDownloading] = useState(false);
  const [exportSuccess, setExportSuccess] = useState<string | null>(null);

  const [openSections, setOpenSections] = useState({
    content: true,
    image: true,
    subject: true,
  });
  const [mobileTab, setMobileTab] = useState<MobileTab>("content");
  const [isMobile, setIsMobile] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const introDoneRef = useRef(false);
  const loadedArtworkIdRef = useRef<string | null>(null);

  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth <= 809.98);
    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  const artworkFromParam = useMemo(() => getArtworkById(artworkParam), [artworkParam]);
  const isPreloadingArtwork = Boolean(
    artworkParam && artworkFromParam && loadedArtworkParam !== artworkParam
  );

  // Preload gallery artwork when ?artwork=<id> is present
  useEffect(() => {
    if (!artworkParam || !artworkFromParam) {
      loadedArtworkIdRef.current = null;
      return;
    }
    if (loadedArtworkIdRef.current === artworkParam) return;

    loadedArtworkIdRef.current = artworkParam;
    let cancelled = false;
    const directRawSrc = artworkFromParam.rawImageSrc;

    const rawImg = new Image();
    rawImg.onload = async () => {
      try {
        const finalImg = directRawSrc
          ? rawImg
          : await extractArtworkFromGalleryCard(rawImg);
        if (cancelled) return;
        introDoneRef.current = true;
        setUploadedImage(finalImg);
        setImageName(artworkFromParam.title);
        setImagePreviewUrl(directRawSrc ?? finalImg.src);
        setState((prev) => ({
          ...prev,
          zoom: directRawSrc ? 1 : 1.04,
          posX: 0,
          posY: 0,
          opacity: 100,
          subjectShape: "ellipse",
          subjectX: 0,
          subjectY: 4,
          subjectWidth: directRawSrc ? 58 : 62,
          subjectHeight: 74,
          softEdge: 35,
          dotsOnSubject: 38,
          dotsOnBackground: 100,
          scanProtection: 55,
        }));
      } finally {
        if (!cancelled) setLoadedArtworkParam(artworkParam);
      }
    };
    rawImg.onerror = () => {
      if (!cancelled) setLoadedArtworkParam(artworkParam);
    };
    rawImg.src = directRawSrc ?? artworkFromParam.imageSrc;

    return () => {
      cancelled = true;
    };
  }, [artworkParam, artworkFromParam]);

  const matrixInfo = useMemo(() => {
    try {
      return { matrix: createQrMatrix(state.link), error: null as string | null };
    } catch (err) {
      return {
        matrix: null,
        error: err instanceof Error ? err.message : "Content too long",
      };
    }
  }, [state.link]);

  // Initial entrance animation + live preview rendering + readability verification
  useEffect(() => {
    const canvas = canvasRef.current;
    const matrix = matrixInfo.matrix;
    if (!canvas || !matrix) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const previewSize = 900;
    if (canvas.width !== previewSize) canvas.width = previewSize;
    if (canvas.height !== previewSize) canvas.height = previewSize;

    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (!introDoneRef.current && !reduced && !artworkParam) {
      let rafId = 0;
      let start: number | null = null;

      const step = (now: number) => {
        if (start === null) start = now + 150;
        const t = (now - start) / 1000;
        renderQrCode(ctx, previewSize, matrix, state, uploadedImage, {
          drawOutline: state.outlineOnly,
          introTime: t,
        });
        if (t < 2.5) {
          rafId = requestAnimationFrame(step);
        } else {
          introDoneRef.current = true;
          renderQrCode(ctx, previewSize, matrix, state, uploadedImage, {
            drawOutline: state.outlineOnly,
          });
        }
      };

      rafId = requestAnimationFrame(step);
      return () => cancelAnimationFrame(rafId);
    }

    introDoneRef.current = true;
    const { risk } = renderQrCode(ctx, previewSize, matrix, state, uploadedImage, {
      drawOutline: state.outlineOnly,
    });

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const report = await checkQrReadability(matrix, state, uploadedImage, risk);
      if (!cancelled) setReadability(report);
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [matrixInfo, state, uploadedImage, artworkParam]);

  const update = useCallback(<K extends keyof StudioState>(key: K, value: StudioState[K]) => {
    introDoneRef.current = true;
    setState((prev) => ({ ...prev, [key]: value }));
  }, []);

  const handleFile = useCallback((file: File | null) => {
    if (!file || !file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      const img = new Image();
      img.onload = () => {
        introDoneRef.current = true;
        setUploadedImage(img);
        setImageName(file.name);
        setImagePreviewUrl(dataUrl);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  }, []);

  const clearImage = useCallback(() => {
    setUploadedImage(null);
    setImageName(null);
    setImagePreviewUrl(null);
    setLoadedArtworkParam(null);
    loadedArtworkIdRef.current = null;
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (artworkParam) {
      router.replace("/studio", { scroll: false });
    }
  }, [artworkParam, router]);

  const handleDownload = useCallback(() => {
    if (!matrixInfo.matrix) return;
    const matrix = matrixInfo.matrix;
    setIsDownloading(true);
    window.setTimeout(() => {
      try {
        const targetPx = EXPORT_DIMENSIONS[state.scale];
        const exportCanvas = document.createElement("canvas");
        exportCanvas.width = targetPx;
        exportCanvas.height = targetPx;
        const ctx = exportCanvas.getContext("2d");
        if (!ctx) {
          setIsDownloading(false);
          return;
        }
        renderQrCode(ctx, targetPx, matrix, state, uploadedImage, {
          drawOutline: false,
        });
        exportCanvas.toBlob((blob) => {
          if (blob) {
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            const prefix = state.format === "stamp" ? "stamp-" : "";
            const filename = `qr-code-${prefix}${targetPx}px.png`;
            a.download = filename;
            a.click();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
            setExportSuccess(filename);
          }
          setIsDownloading(false);
        }, "image/png");
      } catch {
        setIsDownloading(false);
      }
    }, 16);
  }, [matrixInfo.matrix, state, uploadedImage]);

  const handlePreviewPointer = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const nx = (clientX - rect.left) / rect.width;
    const ny = (clientY - rect.top) / rect.height;
    const sx = Math.max(-50, Math.min(50, Math.round((nx - 0.5) * 100)));
    const sy = Math.max(-50, Math.min(50, Math.round((ny - 0.5) * 100)));
    introDoneRef.current = true;
    setState((prev) => ({ ...prev, subjectX: sx, subjectY: sy }));
  };

  const targetDim = EXPORT_DIMENSIONS[state.scale].toLocaleString("en-US");

  const contentSection = (
    <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontSize: "13px",
          fontWeight: 500,
        }}
      >
        <label htmlFor="qr-link-input">Link or text</label>
        <span
          className="mono"
          style={{
            color: matrixInfo.error ? "#9a2b2b" : "var(--muted)",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {matrixInfo.matrix
            ? `${matrixInfo.matrix.size}×${matrixInfo.matrix.size}${
                matrixInfo.matrix.size > 33 ? " · shorten link" : ""
              }`
            : "too much data"}
        </span>
      </div>
      <input
        id="qr-link-input"
        type="text"
        value={state.link}
        onChange={(e) => update("link", e.target.value)}
        placeholder="https://example.com"
        style={{
          width: "100%",
          height: "42px",
          padding: "0 12px",
          borderRadius: "var(--r-sm)",
          border: matrixInfo.error ? "1px solid #d9434f" : "1px solid transparent",
          background: "#eae6f2",
          color: "var(--ink)",
          fontFamily: "var(--sans)",
          fontSize: "13px",
          fontWeight: 500,
          outline: "none",
        }}
      />
    </div>
  );

  const imageSection = (
    <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={(e) => handleFile(e.target.files?.[0] ?? null)}
      />

      <div
        role="button"
        tabIndex={0}
        onClick={() => fileInputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingFile(true);
        }}
        onDragLeave={() => setIsDraggingFile(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDraggingFile(false);
          handleFile(e.dataTransfer.files?.[0] ?? null);
        }}
        style={{
          borderRadius: "var(--r-md)",
          background: isDraggingFile ? "#dfd9ec" : "#eae6f2",
          border: isDraggingFile ? "1.5px dashed var(--ink)" : "1.5px dashed transparent",
          padding: imageName ? "14px" : "24px 16px",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          gap: "8px",
          cursor: "pointer",
          position: "relative",
        }}
      >
        {imageName ? (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
              width: "100%",
              textAlign: "left",
            }}
          >
            {imagePreviewUrl && (
              <img
                src={imagePreviewUrl}
                alt={imageName}
                style={{
                  width: "48px",
                  height: "48px",
                  borderRadius: "8px",
                  objectFit: "cover",
                  flexShrink: 0,
                  background: "#fff",
                }}
              />
            )}
            <div style={{ flex: 1, minWidth: 0 }}>
              <p
                style={{
                  fontSize: "13px",
                  fontWeight: 600,
                  color: "var(--ink)",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {imageName}
              </p>
              <p style={{ fontSize: "12px", color: "var(--muted)", marginTop: "2px" }}>
                {isPreloadingArtwork ? "Preparing artwork..." : "Click or drop to replace"}
              </p>
            </div>
            <button
              type="button"
              aria-label="Remove image"
              title="Remove image"
              onClick={(e) => {
                e.stopPropagation();
                clearImage();
              }}
              style={{
                width: "28px",
                height: "28px",
                borderRadius: "999px",
                background: "#fff",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <X size={14} />
            </button>
          </div>
        ) : (
          <>
            <span
              style={{
                width: "32px",
                height: "32px",
                borderRadius: "8px",
                background: "#fff",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Upload size={15} />
            </span>
            <span style={{ fontSize: "14px", fontWeight: 500 }}>Drag an image here</span>
            <span style={{ fontSize: "12px", color: "var(--muted)" }}>
              or click to browse · PNG, JPG, SVG, WebP
            </span>
          </>
        )}
      </div>

      <StudioSlider
        label="Zoom"
        value={state.zoom}
        min={0.5}
        max={3}
        step={0.05}
        defaultValue={DEFAULT_STUDIO_STATE.zoom}
        formatValue={(v) => `${v.toFixed(2)}×`}
        onChange={(v) => update("zoom", v)}
      />
      <StudioSlider
        label="Position X"
        value={state.posX}
        min={-50}
        max={50}
        step={1}
        defaultValue={DEFAULT_STUDIO_STATE.posX}
        formatValue={(v) => `${v}%`}
        onChange={(v) => update("posX", v)}
      />
      <StudioSlider
        label="Position Y"
        value={state.posY}
        min={-50}
        max={50}
        step={1}
        defaultValue={DEFAULT_STUDIO_STATE.posY}
        formatValue={(v) => `${v}%`}
        onChange={(v) => update("posY", v)}
      />
      <StudioSlider
        label="Brightness"
        value={state.brightness}
        min={0.5}
        max={1.5}
        step={0.02}
        defaultValue={DEFAULT_STUDIO_STATE.brightness}
        formatValue={(v) => `${v.toFixed(2)}×`}
        onChange={(v) => update("brightness", v)}
      />
      <StudioSlider
        label="Contrast"
        value={state.contrast}
        min={0.5}
        max={1.5}
        step={0.02}
        defaultValue={DEFAULT_STUDIO_STATE.contrast}
        formatValue={(v) => `${v.toFixed(2)}×`}
        onChange={(v) => update("contrast", v)}
      />
      <StudioSlider
        label="Saturation"
        value={state.saturation}
        min={0}
        max={2}
        step={0.05}
        defaultValue={DEFAULT_STUDIO_STATE.saturation}
        formatValue={(v) => `${v.toFixed(2)}×`}
        onChange={(v) => update("saturation", v)}
      />
      <StudioSlider
        label="Opacity"
        value={state.opacity}
        min={0}
        max={100}
        step={1}
        defaultValue={DEFAULT_STUDIO_STATE.opacity}
        formatValue={(v) => `${v}%`}
        onChange={(v) => update("opacity", v)}
      />
    </div>
  );

  const subjectSection = (
    <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
      <p style={{ fontSize: "13px", lineHeight: 1.45, color: "var(--muted)" }}>
        Mark the part of your image that matters most. The dots get lighter there, so it stays
        visible. Drag the outline on the preview to move it.
      </p>

      <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
        <span style={{ fontSize: "13px", fontWeight: 500 }}>Area</span>
        <div
          role="radiogroup"
          aria-label="Subject area shape"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, 1fr)",
            background: "#eae6f2",
            borderRadius: "999px",
            padding: "3px",
          }}
        >
          {(["ellipse", "rectangle", "off"] as SubjectShape[]).map((shape) => {
            const active = state.subjectShape === shape;
            return (
              <button
                key={shape}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => update("subjectShape", shape)}
                className="mono"
                style={{
                  height: "32px",
                  borderRadius: "999px",
                  background: active ? "#fff" : "transparent",
                  color: active ? "var(--ink)" : "var(--muted)",
                  fontWeight: active ? 600 : 500,
                  textTransform: "uppercase",
                  boxShadow: active ? "0 1px 4px rgba(17,17,17,0.08)" : "none",
                }}
              >
                {shape}
              </button>
            );
          })}
        </div>
      </div>

      <label
        style={{
          display: "flex",
          alignItems: "center",
          gap: "8px",
          fontSize: "13px",
          fontWeight: 500,
          cursor: "pointer",
        }}
      >
        <input
          type="checkbox"
          checked={state.outlineOnly}
          onChange={(e) => update("outlineOnly", e.target.checked)}
          style={{ accentColor: "var(--ink)", width: "15px", height: "15px" }}
        />
        <span>Show outline preview only</span>
      </label>

      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
        <span className="mono" style={{ color: "var(--muted)", fontSize: "11px" }}>
          POSITION
        </span>
        <StudioSlider
          label="Horizontal"
          value={state.subjectX}
          min={-50}
          max={50}
          step={1}
          defaultValue={DEFAULT_STUDIO_STATE.subjectX}
          formatValue={(v) => `${v}%`}
          onChange={(v) => update("subjectX", v)}
        />
        <StudioSlider
          label="Vertical"
          value={state.subjectY}
          min={-50}
          max={50}
          step={1}
          defaultValue={DEFAULT_STUDIO_STATE.subjectY}
          formatValue={(v) => `${v}%`}
          onChange={(v) => update("subjectY", v)}
        />
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
        <span className="mono" style={{ color: "var(--muted)", fontSize: "11px" }}>
          SIZE
        </span>
        <StudioSlider
          label="Width"
          value={state.subjectWidth}
          min={15}
          max={95}
          step={1}
          defaultValue={DEFAULT_STUDIO_STATE.subjectWidth}
          formatValue={(v) => `${v}%`}
          onChange={(v) => update("subjectWidth", v)}
        />
        <StudioSlider
          label="Height"
          value={state.subjectHeight}
          min={15}
          max={95}
          step={1}
          defaultValue={DEFAULT_STUDIO_STATE.subjectHeight}
          formatValue={(v) => `${v}%`}
          onChange={(v) => update("subjectHeight", v)}
        />
        <StudioSlider
          label="Soft edge"
          value={state.softEdge}
          min={0}
          max={100}
          step={1}
          defaultValue={DEFAULT_STUDIO_STATE.softEdge}
          formatValue={(v) => `${v}%`}
          onChange={(v) => update("softEdge", v)}
        />
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
        <span className="mono" style={{ color: "var(--muted)", fontSize: "11px" }}>
          DOTS
        </span>
        <StudioSlider
          label="On the subject"
          value={state.dotsOnSubject}
          min={0}
          max={100}
          step={1}
          defaultValue={DEFAULT_STUDIO_STATE.dotsOnSubject}
          formatValue={(v) => `${v}%`}
          onChange={(v) => update("dotsOnSubject", v)}
        />
        <StudioSlider
          label="On the background"
          value={state.dotsOnBackground}
          min={0}
          max={100}
          step={1}
          defaultValue={DEFAULT_STUDIO_STATE.dotsOnBackground}
          formatValue={(v) => `${v}%`}
          onChange={(v) => update("dotsOnBackground", v)}
        />
        <StudioSlider
          label="Scan protection"
          value={state.scanProtection}
          min={0}
          max={100}
          step={1}
          defaultValue={DEFAULT_STUDIO_STATE.scanProtection}
          formatValue={(v) => `${v}%`}
          onChange={(v) => update("scanProtection", v)}
        />
      </div>

      <button
        type="button"
        className="mono"
        onClick={() => setState(DEFAULT_STUDIO_STATE)}
        style={{
          marginTop: "4px",
          display: "inline-flex",
          alignItems: "center",
          gap: "6px",
          color: "var(--muted)",
          alignSelf: "flex-start",
        }}
      >
        <RotateCcw size={12} />
        <span>RESET ALL</span>
      </button>
    </div>
  );

  return (
    <div className="page page-studio">
      <Backdrop />

      <header className="header">
        <Link href="/" className="mono" style={{ textTransform: "uppercase", fontWeight: 600 }}>
          <span className="link-text">← QR CODES</span>
        </Link>
        <span className="mono" style={{ color: "var(--muted)", textTransform: "uppercase" }}>
          QR STUDIO
        </span>
      </header>

      <main className="studio-tool">
        <div
          style={{
            background: "var(--panel)",
            borderRadius: isMobile ? "var(--r-md)" : "var(--r-lg)",
            padding: isMobile ? "16px" : "20px",
            display: "grid",
            gridTemplateColumns: isMobile ? "1fr" : "336px 1fr",
            gap: isMobile ? "16px" : "24px",
            alignItems: "start",
            boxShadow: "0 1px 2px rgba(17, 17, 17, 0.04)",
          }}
        >
          {!isMobile && (
            <aside
              aria-label="QR studio controls"
              style={{
                background: "#fff",
                borderRadius: "var(--r-md)",
                padding: "16px",
                display: "flex",
                flexDirection: "column",
                gap: "16px",
                maxHeight: "740px",
                overflowY: "auto",
              }}
            >
              <div style={{ borderBottom: "1px solid var(--line)", paddingBottom: "16px" }}>
                <button
                  type="button"
                  onClick={() => setOpenSections((s) => ({ ...s, content: !s.content }))}
                  style={{
                    width: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    marginBottom: openSections.content ? "12px" : 0,
                  }}
                >
                  <span className="mono" style={{ fontWeight: 600 }}>
                    01 CONTENT
                  </span>
                  <ChevronDown
                    size={15}
                    style={{
                      transform: openSections.content ? "rotate(0deg)" : "rotate(-90deg)",
                      transition: "transform 0.2s",
                    }}
                  />
                </button>
                {openSections.content && contentSection}
              </div>

              <div style={{ borderBottom: "1px solid var(--line)", paddingBottom: "16px" }}>
                <button
                  type="button"
                  onClick={() => setOpenSections((s) => ({ ...s, image: !s.image }))}
                  style={{
                    width: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    marginBottom: openSections.image ? "12px" : 0,
                  }}
                >
                  <span className="mono" style={{ fontWeight: 600 }}>
                    02 IMAGE
                  </span>
                  <ChevronDown
                    size={15}
                    style={{
                      transform: openSections.image ? "rotate(0deg)" : "rotate(-90deg)",
                      transition: "transform 0.2s",
                    }}
                  />
                </button>
                {openSections.image && imageSection}
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => setOpenSections((s) => ({ ...s, subject: !s.subject }))}
                  style={{
                    width: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    marginBottom: openSections.subject ? "12px" : 0,
                  }}
                >
                  <span className="mono" style={{ fontWeight: 600 }}>
                    03 SUBJECT
                  </span>
                  <ChevronDown
                    size={15}
                    style={{
                      transform: openSections.subject ? "rotate(0deg)" : "rotate(-90deg)",
                      transition: "transform 0.2s",
                    }}
                  />
                </button>
                {openSections.subject && subjectSection}
              </div>
            </aside>
          )}

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              gap: "20px",
              minHeight: isMobile ? "auto" : "740px",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: "8px",
              }}
            >
              <span className="mono" style={{ color: "var(--muted)" }}>
                PREVIEW
              </span>
              {readability.label && (
                <span
                  className="mono"
                  role="status"
                  title={readability.detail}
                  style={{
                    color: readability.status === "bad" ? "#9a2b2b" : "#7a5308",
                    background: readability.status === "bad" ? "#fdeaea" : "#fef4dc",
                    padding: "4px 10px",
                    borderRadius: "999px",
                  }}
                >
                  {readability.label}
                </span>
              )}
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flex: 1,
              }}
            >
              <div
                style={{
                  position: "relative",
                  width: "min(100%, 520px)",
                  aspectRatio: "1",
                  background: state.format === "stamp" ? "transparent" : "#fff",
                  borderRadius: state.format === "stamp" ? "0" : "var(--r-sm)",
                  overflow: state.format === "stamp" ? "visible" : "hidden",
                  boxShadow:
                    state.format === "stamp" ? "none" : "0 8px 32px rgba(17, 17, 17, 0.06)",
                  filter:
                    state.format === "stamp"
                      ? "drop-shadow(0 8px 28px rgba(17, 17, 17, 0.1))"
                      : "none",
                  touchAction: "none",
                }}
              >
                {matrixInfo.error ? (
                  <div
                    style={{
                      width: "100%",
                      height: "100%",
                      background: "#fff",
                      borderRadius: "var(--r-sm)",
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      justifyContent: "center",
                      padding: "24px",
                      textAlign: "center",
                      gap: "8px",
                    }}
                  >
                    <p style={{ color: "#d9434f", fontWeight: 600, fontSize: "18px" }}>
                      Could not generate the QR code
                    </p>
                    <p style={{ color: "var(--muted)", fontSize: "14px" }}>
                      {matrixInfo.error}
                    </p>
                  </div>
                ) : (
                  <canvas
                    ref={canvasRef}
                    aria-label="QR code preview"
                    onPointerDown={(e) => {
                      if (state.subjectShape === "off") return;
                      setIsDraggingSubject(true);
                      e.currentTarget.setPointerCapture(e.pointerId);
                      handlePreviewPointer(e.clientX, e.clientY);
                    }}
                    onPointerMove={(e) => {
                      if (!isDraggingSubject) return;
                      handlePreviewPointer(e.clientX, e.clientY);
                    }}
                    onPointerUp={() => setIsDraggingSubject(false)}
                    style={{
                      width: "100%",
                      height: "100%",
                      display: "block",
                      cursor:
                        state.subjectShape !== "off"
                          ? isDraggingSubject
                            ? "grabbing"
                            : "grab"
                          : "default",
                    }}
                  />
                )}
                {!uploadedImage && !isPreloadingArtwork && !matrixInfo.error && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="mono"
                    style={{
                      position: "absolute",
                      top: "50%",
                      left: "50%",
                      transform: "translate(-50%, -50%)",
                      background: "var(--ink)",
                      color: "var(--bone)",
                      borderRadius: "999px",
                      padding: "7px 14px",
                      whiteSpace: "nowrap",
                      fontSize: "11px",
                      fontWeight: 600,
                    }}
                  >
                    YOUR IMAGE GOES HERE
                  </button>
                )}
              </div>
            </div>

            {isMobile && (
              <div
                style={{
                  background: "#fff",
                  borderRadius: "var(--r-md)",
                  padding: "12px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "14px",
                }}
              >
                <div
                  role="tablist"
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(3, 1fr)",
                    background: "#eae6f2",
                    borderRadius: "999px",
                    padding: "3px",
                  }}
                >
                  {(["content", "image", "subject"] as MobileTab[]).map((tab) => {
                    const active = mobileTab === tab;
                    return (
                      <button
                        key={tab}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setMobileTab(tab)}
                        className="mono"
                        style={{
                          height: "34px",
                          borderRadius: "999px",
                          background: active ? "#fff" : "transparent",
                          color: active ? "var(--ink)" : "var(--muted)",
                          fontWeight: active ? 600 : 500,
                          textTransform: "uppercase",
                        }}
                      >
                        {tab}
                      </button>
                    );
                  })}
                </div>
                {mobileTab === "content" && contentSection}
                {mobileTab === "image" && imageSection}
                {mobileTab === "subject" && subjectSection}
              </div>
            )}

            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "12px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  gap: "10px",
                  width: isMobile ? "100%" : "auto",
                }}
              >
                <div
                  role="radiogroup"
                  aria-label="Format"
                  style={{
                    display: "inline-grid",
                    gridTemplateColumns: "1fr 1fr",
                    background: "#eae6f2",
                    borderRadius: "999px",
                    padding: "3px",
                    width: isMobile ? "100%" : "auto",
                  }}
                >
                  {(["card", "stamp"] as OutputFormat[]).map((fmt) => {
                    const active = state.format === fmt;
                    return (
                      <button
                        key={fmt}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => update("format", fmt)}
                        className="mono"
                        style={{
                          height: "34px",
                          padding: "0 14px",
                          borderRadius: "999px",
                          background: active ? "#fff" : "transparent",
                          color: active ? "var(--ink)" : "var(--muted)",
                          fontWeight: active ? 600 : 500,
                          textTransform: "uppercase",
                        }}
                      >
                        {fmt}
                      </button>
                    );
                  })}
                </div>

                <div
                  role="radiogroup"
                  aria-label="PNG size"
                  style={{
                    display: "inline-grid",
                    gridTemplateColumns: "repeat(5, 1fr)",
                    background: "#eae6f2",
                    borderRadius: "999px",
                    padding: "3px",
                    width: isMobile ? "100%" : "auto",
                  }}
                >
                  {SCALE_OPTIONS.map((sc) => {
                    const active = state.scale === sc;
                    return (
                      <button
                        key={sc}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => update("scale", sc)}
                        className="mono"
                        style={{
                          height: "34px",
                          padding: "0 10px",
                          borderRadius: "999px",
                          background: active ? "#fff" : "transparent",
                          color: active ? "var(--ink)" : "var(--muted)",
                          fontWeight: active ? 600 : 500,
                        }}
                      >
                        {sc}×
                      </button>
                    );
                  })}
                </div>

                <span
                  className="mono"
                  style={{ color: "var(--muted)", fontVariantNumeric: "tabular-nums" }}
                >
                  {targetDim} × {targetDim} PX
                </span>
              </div>

              <button
                type="button"
                onClick={handleDownload}
                disabled={isDownloading || Boolean(matrixInfo.error)}
                className="mono"
                style={{
                  background: "var(--ink)",
                  color: "var(--bone)",
                  height: "42px",
                  padding: "0 22px",
                  borderRadius: "999px",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "8px",
                  width: isMobile ? "100%" : "auto",
                  fontWeight: 600,
                  textTransform: "uppercase",
                  transition: "background-color 0.2s",
                  opacity: isDownloading || matrixInfo.error ? 0.6 : 1,
                }}
              >
                <Download size={14} />
                <span>{isDownloading ? "RENDERING..." : "DOWNLOAD PNG"}</span>
              </button>

              {exportSuccess && (
                <div
                  className="mono"
                  role="status"
                  style={{
                    flex: "1 1 100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: isMobile ? "center" : "flex-end",
                    gap: "6px",
                    color: "var(--muted)",
                    animation: "viewerRise 0.35s var(--ease) both",
                  }}
                >
                  <Check size={13} />
                  <span>Saved {exportSuccess}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      <FaqAccordion />
    </div>
  );
}
