import { useEffect, useRef, useState, type RefObject } from "react";

interface StockifyBoxScrollVideoProps {
  scrollSectionRef: RefObject<HTMLElement | null>;
}

const FRAME_COUNT = 120;
const MAX_CONCURRENT_LOADS = 6;

const clamp = (value: number, min = 0, max = 1) =>
  Math.min(Math.max(value, min), max);

const smoothstep = (start: number, end: number, value: number) => {
  const progress = clamp((value - start) / (end - start));
  return progress * progress * (3 - 2 * progress);
};

const getFrameUrl = (frameIndex: number) =>
  `/stockify-box-frames/frame-${String(frameIndex + 1).padStart(3, "0")}.webp`;

const getPriorityOrder = () => {
  const landmarks = [
    0, 1, 2, 3, 4, 5, 6, 7, 8,
    Math.round((FRAME_COUNT - 1) * 0.25),
    Math.round((FRAME_COUNT - 1) * 0.5),
    Math.round((FRAME_COUNT - 1) * 0.75),
    FRAME_COUNT - 1,
  ];
  const seen = new Set(landmarks);

  for (let index = 0; index < FRAME_COUNT; index += 1) {
    if (!seen.has(index)) landmarks.push(index);
  }

  return landmarks;
};

export function StockifyBoxScrollVideo({
  scrollSectionRef,
}: StockifyBoxScrollVideoProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [canvasReady, setCanvasReady] = useState(false);
  const [frameError, setFrameError] = useState(false);

  useEffect(() => {
    const section = scrollSectionRef.current;
    const canvas = canvasRef.current;

    if (!section || !canvas || typeof window === "undefined") return;

    const context = canvas.getContext("2d", { alpha: true });
    if (!context) {
      setFrameError(true);
      return;
    }

    const reducedMotionQuery = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    );
    const frames: Array<HTMLImageElement | null> = Array(FRAME_COUNT).fill(null);
    const queuedFrames = getPriorityOrder();
    const loadingFrames = new Set<number>();
    const pendingImages = new Set<HTMLImageElement>();
    let reducedMotion = reducedMotionQuery.matches;
    let animationFrame: number | null = null;
    let currentTargetFrame = reducedMotion ? FRAME_COUNT - 1 : 0;
    let displayedFrame = -1;
    let loadedFrameCount = 0;
    let activeLoads = 0;
    let destroyed = false;

    const setHeroProgress = (progress: number) => {
      const secondaryOpacity = 1 - smoothstep(0.2, 0.55, progress);
      const primaryOpacity = 1 - smoothstep(0.38, 0.72, progress);
      const finalOpacity = smoothstep(0.78, 0.92, progress);
      const visualScale = 1 + smoothstep(0.5, 0.9, progress) * 0.07;

      section.style.setProperty(
        "--hero-secondary-opacity",
        secondaryOpacity.toFixed(4),
      );
      section.style.setProperty(
        "--hero-primary-opacity",
        primaryOpacity.toFixed(4),
      );
      section.style.setProperty("--hero-final-opacity", finalOpacity.toFixed(4));
      section.style.setProperty(
        "--hero-copy-y",
        `${(-10 * smoothstep(0.2, 0.7, progress)).toFixed(2)}px`,
      );
      section.style.setProperty("--hero-video-scale", visualScale.toFixed(4));
      section.dataset.finalPhase = String(progress >= 0.78);
    };

    const updateDiagnostics = (progress: number) => {
      if (!import.meta.env.DEV) return;

      section.dataset.scrollProgress = progress.toFixed(4);
      section.dataset.targetFrame = String(currentTargetFrame);
      section.dataset.displayedFrame = String(displayedFrame);
      section.dataset.frameLoaded = String(Boolean(frames[currentTargetFrame]));
      section.dataset.loadedFrameCount = String(loadedFrameCount);
      section.dataset.totalFrameCount = String(FRAME_COUNT);
    };

    const findClosestLoadedFrame = (targetFrame: number) => {
      if (frames[targetFrame]) return targetFrame;

      for (let distance = 1; distance < FRAME_COUNT; distance += 1) {
        const before = targetFrame - distance;
        const after = targetFrame + distance;

        if (before >= 0 && frames[before]) return before;
        if (after < FRAME_COUNT && frames[after]) return after;
      }

      return -1;
    };

    const drawFrame = (frameIndex: number, force = false) => {
      const image = frames[frameIndex];
      if (!image || (!force && frameIndex === displayedFrame)) return;

      const canvasWidth = canvas.width;
      const canvasHeight = canvas.height;
      const scale = Math.min(
        canvasWidth / image.naturalWidth,
        canvasHeight / image.naturalHeight,
      );
      const drawWidth = image.naturalWidth * scale;
      const drawHeight = image.naturalHeight * scale;

      context.clearRect(0, 0, canvasWidth, canvasHeight);
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";
      context.drawImage(
        image,
        (canvasWidth - drawWidth) / 2,
        (canvasHeight - drawHeight) / 2,
        drawWidth,
        drawHeight,
      );

      displayedFrame = frameIndex;
      if (!destroyed) setCanvasReady(true);
    };

    const drawBestAvailableFrame = (force = false) => {
      const frameIndex = findClosestLoadedFrame(currentTargetFrame);
      if (frameIndex >= 0) drawFrame(frameIndex, force);
    };

    const syncCanvasSize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(1, Math.round(rect.width * dpr));
      const height = Math.max(1, Math.round(rect.height * dpr));

      if (canvas.width === width && canvas.height === height) return false;

      canvas.width = width;
      canvas.height = height;
      displayedFrame = -1;
      return true;
    };

    const prioritizeFrame = (frameIndex: number) => {
      if (frames[frameIndex] || loadingFrames.has(frameIndex)) return;

      const queuedIndex = queuedFrames.indexOf(frameIndex);
      if (queuedIndex >= 0) queuedFrames.splice(queuedIndex, 1);
      queuedFrames.unshift(frameIndex);
    };

    const pumpFrameQueue = () => {
      if (destroyed) return;

      while (activeLoads < MAX_CONCURRENT_LOADS && queuedFrames.length > 0) {
        const frameIndex = queuedFrames.shift();
        if (frameIndex === undefined) break;
        if (frames[frameIndex] || loadingFrames.has(frameIndex)) continue;

        activeLoads += 1;
        loadingFrames.add(frameIndex);
        const image = new Image();
        image.decoding = "async";
        if (frameIndex === 0) image.fetchPriority = "high";
        pendingImages.add(image);

        const finishLoad = () => {
          activeLoads -= 1;
          loadingFrames.delete(frameIndex);
          pendingImages.delete(image);
          pumpFrameQueue();
        };

        image.onload = () => {
          if (destroyed) return;

          frames[frameIndex] = image;
          loadedFrameCount += 1;
          if (frameIndex === currentTargetFrame || displayedFrame < 0) {
            drawBestAvailableFrame();
          }
          updateDiagnostics(Number(section.dataset.scrollProgress ?? 0));

          if (
            import.meta.env.DEV &&
            (loadedFrameCount === 1 ||
              loadedFrameCount % 30 === 0 ||
              loadedFrameCount === FRAME_COUNT)
          ) {
            console.debug("[Stockify Hero frames]", {
              loadedFrameCount,
              totalFrameCount: FRAME_COUNT,
              displayedFrame,
              currentTargetFrame,
            });
          }

          finishLoad();
        };

        image.onerror = () => {
          if (!destroyed && frameIndex === 0) setFrameError(true);
          if (import.meta.env.DEV) {
            console.warn("[Stockify Hero frame failed]", {
              frameIndex,
              url: image.src,
            });
          }
          finishLoad();
        };

        image.src = getFrameUrl(frameIndex);
      }
    };

    const updateFrameFromScroll = () => {
      animationFrame = null;
      const canvasResized = syncCanvasSize();
      let progress = 0;

      if (reducedMotion) {
        currentTargetFrame = FRAME_COUNT - 1;
        setHeroProgress(0);
      } else {
        const rect = section.getBoundingClientRect();
        const scrollableDistance = Math.max(
          section.offsetHeight - window.innerHeight,
          1,
        );
        progress = clamp(-rect.top / scrollableDistance);
        currentTargetFrame =
          progress <= 0
            ? 0
            : progress >= 1
              ? FRAME_COUNT - 1
              : Math.floor(progress * (FRAME_COUNT - 1));
        setHeroProgress(progress);
      }

      prioritizeFrame(currentTargetFrame);
      pumpFrameQueue();
      drawBestAvailableFrame(canvasResized);
      updateDiagnostics(progress);
    };

    const requestUpdate = () => {
      if (animationFrame === null) {
        animationFrame = window.requestAnimationFrame(updateFrameFromScroll);
      }
    };

    const handleMotionPreference = (event: MediaQueryListEvent) => {
      reducedMotion = event.matches;
      section.dataset.reducedMotion = String(reducedMotion);
      requestUpdate();
    };

    section.dataset.reducedMotion = String(reducedMotion);
    window.addEventListener("scroll", requestUpdate, { passive: true });
    window.addEventListener("resize", requestUpdate, { passive: true });
    reducedMotionQuery.addEventListener("change", handleMotionPreference);

    const resizeObserver = new ResizeObserver(requestUpdate);
    resizeObserver.observe(canvas);

    prioritizeFrame(0);
    prioritizeFrame(currentTargetFrame);
    pumpFrameQueue();
    requestUpdate();

    return () => {
      destroyed = true;
      window.removeEventListener("scroll", requestUpdate);
      window.removeEventListener("resize", requestUpdate);
      reducedMotionQuery.removeEventListener("change", handleMotionPreference);
      resizeObserver.disconnect();
      if (animationFrame !== null) window.cancelAnimationFrame(animationFrame);
      pendingImages.forEach((image) => {
        image.onload = null;
        image.onerror = null;
      });
    };
  }, [scrollSectionRef]);

  return (
    <div
      className="stockify-box-visual"
      data-ready={canvasReady ? "true" : undefined}
      data-error={frameError ? "true" : undefined}
      aria-hidden="true"
    >
      <div className="stockify-box-glow" />
      <img
        className="stockify-box-placeholder"
        src={getFrameUrl(0)}
        alt=""
        loading="eager"
        decoding="async"
        fetchPriority="high"
        onError={() => setFrameError(true)}
      />
      <canvas ref={canvasRef} className="stockify-box-canvas" width={1} height={1} />
    </div>
  );
}
