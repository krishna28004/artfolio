"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import GalleryLoading, { LoadingRing } from "@/components/exhibition/GalleryLoading";
import type { GalleryArtwork } from "@/components/exhibition/GalleryScene";
import { ExhibitionErrorBoundary } from "@/components/exhibition/ExhibitionErrorBoundary";
import { ArtworkDetailModal } from "@/components/exhibition/ArtworkDetailModal";
import { MobileControls } from "@/components/exhibition/MobileControls";
import { Artwork } from "@/features/artwork/data/artworks";
import { getMuseumSlot } from "@/features/artwork/data/museum-slots";
import { isValid3DPosition } from "@/features/artwork/utils/exhibition-validation";
import { safeRequestPointerLock } from "@/components/exhibition/controllers/pointer-lock-manager";
import { isTouchCapable, isFinePointerOnly } from "@/components/exhibition/touch/touch-controller";

const loadGallery = () => import("@/components/exhibition/GalleryScene").then(m => m.GalleryScene);
const GalleryScene = dynamic(loadGallery, { ssr: false });

export default function ExhibitionPage() {
  const [hd, setHd] = useState(false);
  const [sound, setSound] = useState(true);
  const [light, setLight] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [thirdPerson, setThirdPerson] = useState(false);
  const [playerState, setPlayerState] = useState<"loading" | "ready" | "failed">("loading");
  const playerReady = useCallback(() => setPlayerState("ready"), []);
  const playerError = useCallback(() => {
    setPlayerState("failed");
    setThirdPerson(false);
  }, []);
  const toggleView = () => {
    setPlayerState("loading");
    setThirdPerson(!thirdPerson);
  };
  const [entered, setEntered] = useState(false);
  const [showWalkHint, setShowWalkHint] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showHUD, setShowHUD] = useState(false);
  const [dbArtworks, setDbArtworks] = useState<GalleryArtwork[]>([]);
  const [catalogState, setCatalogState] = useState<"loading" | "ready" | "empty" | "error">("loading");
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [focusedArtwork, setFocusedArtwork] = useState<GalleryArtwork | null>(null);
  const [selectedArtworkModal, setSelectedArtworkModal] = useState<GalleryArtwork | null>(null);
  const [isPointerLocked, setIsPointerLocked] = useState(false);
  const [useLegacyHall, setUseLegacyHall] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      setUseLegacyHall(new URLSearchParams(window.location.search).get("legacy") === "true");
      setPrefersReducedMotion(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  // Listen for prefers-reduced-motion changes
  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const handler = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  // Only persisted public artworks are rendered. An outage never becomes a seed exhibition.
  useEffect(() => {
    let isMounted = true;
    const controller = new AbortController();
    const deadline = window.setTimeout(() => controller.abort(), 15000);
    fetch("/api/artworks?exhibition=1", { signal: controller.signal })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok || !data.success || !Array.isArray(data.data)) throw new Error("Catalog unavailable");
        return data;
      })
      .then((data) => {
        if (!isMounted) return;
        const formatted: GalleryArtwork[] = (data.data as Artwork[])
          .filter((art) => !!getMuseumSlot(art.wallIdentifier) || isValid3DPosition(art.position3D))
          .map((art) => ({
            id: art.id, title: art.title, artist: art.artist, year: art.year,
            description: art.description, medium: art.medium, dimensions: art.dimensions,
            price: art.price, isAvailable: art.isAvailable,
            url: art.textureUrl || art.imageUrl,
            previewUrl: art.thumbnailUrl,
            position: art.position3D as [number, number, number],
            rotation: art.rotation3D || [0, 0, 0],
            catalogPlacement: data.schema === "publication",
          }));
        window.clearTimeout(deadline);
        setDbArtworks(formatted);
        setCatalogState(formatted.length ? "ready" : "empty");
      })
      .catch(() => {
        if (isMounted) { setDbArtworks([]); setCatalogState("error"); }
      });
    return () => { isMounted = false; window.clearTimeout(deadline); controller.abort(); };
  }, [catalogAttempt]);
  const triggerWalkHint = useCallback(() => {
    setShowWalkHint(true);
    const timer = setTimeout(() => setShowWalkHint(false), 6000);
    return () => clearTimeout(timer);
  }, []);

  // Restore onboarded state from localStorage
  useEffect(() => {
    const timer = setTimeout(() => {
      const nav = navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string }; deviceMemory?: number };
      const automatic = Boolean(nav.connection?.saveData || ["slow-2g", "2g", "3g"].includes(nav.connection?.effectiveType ?? "") || (nav.deviceMemory ?? 8) <= 4);
      let preference: string | null = null;
      let returning = false;
      try {
        setSound(localStorage.getItem("artfolio_steps") !== "off");
        preference = localStorage.getItem("artfolio_gallery_quality");
        returning = Boolean(localStorage.getItem("artfolio_onboarded"));
      } catch { /* Storage is optional. */ }
      setLight(preference ? preference === "light" : automatic);
      if (returning) {
        setEntered(true);
        triggerWalkHint();
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [triggerWalkHint]);

  function toggleQuality() {
    setHd(false);
    setLight(!light);
    try { localStorage.setItem("artfolio_gallery_quality", light ? "full" : "light"); } catch { /* Session only. */ }
  }

  const completeOnboarding = () => {
    if (typeof window !== "undefined") {
      try { localStorage.setItem("artfolio_onboarded", "true"); } catch { /* Session only. */ }
    }
    setEntered(true);
    triggerWalkHint();
  };

  // Sync fullscreen state
  useEffect(() => {
    const handleFullscreenChange = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element };
      setIsFullscreen(!!(document.fullscreenElement || doc.webkitFullscreenElement));
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("webkitfullscreenchange", handleFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener("webkitfullscreenchange", handleFullscreenChange);
    };
  }, []);

  const toggleFullscreen = async () => {
    try {
      const doc = document as Document & {
        webkitFullscreenElement?: Element;
        webkitExitFullscreen?: () => Promise<void>;
      };
      const elem = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void>;
      };

      if (!document.fullscreenElement && !doc.webkitFullscreenElement) {
        if (elem.requestFullscreen) {
          await elem.requestFullscreen();
        } else if (elem.webkitRequestFullscreen) {
          await elem.webkitRequestFullscreen();
        }
      } else {
        if (doc.exitFullscreen) {
          await doc.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        }
      }
    } catch (err) {
      console.warn("Fullscreen toggle failed:", err);
    }
  };

  // Keyboard shortcut: Press 'E', 'V', or 'Enter' to open artwork inspection modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (selectedArtworkModal) return; // Modal manages its own keys (like Escape)
      if (e.target instanceof Element && e.target.closest("button,a,input,textarea,select,[contenteditable]")) return;
      if (
        (e.code === "KeyE" ||
          e.code === "KeyV" ||
          e.key === "e" ||
          e.key === "E" ||
          e.key === "v" ||
          e.key === "V" ||
          e.code === "Enter") &&
        focusedArtwork &&
        entered
      ) {
        e.preventDefault();
        setSelectedArtworkModal(focusedArtwork);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [focusedArtwork, entered, selectedArtworkModal]);

  // Dismiss walk hint on interaction
  useEffect(() => {
    if (!showWalkHint) return;
    const dismiss = () => setShowWalkHint(false);
    window.addEventListener("dblclick", dismiss);
    window.addEventListener("keydown", dismiss);
    window.addEventListener("pointerdown", dismiss);
    return () => {
      window.removeEventListener("dblclick", dismiss);
      window.removeEventListener("keydown", dismiss);
      window.removeEventListener("pointerdown", dismiss);
    };
  }, [showWalkHint]);

  // Designated desktop mouse-look entry via trusted user gesture
  const enterMouseLook = useCallback(() => {
    if (selectedArtworkModal) return;
    const canvas = document.querySelector("canvas");
    if (canvas) {
      safeRequestPointerLock(canvas, {
        isTouchDevice: isTouchCapable() && !isFinePointerOnly(),
      }).catch(() => {});
    }
  }, [selectedArtworkModal]);

  return (
    <div className="fixed inset-0 w-full h-[100dvh] overflow-hidden bg-[#0d0d0d] select-none">
      {catalogState !== "ready" && (
        <div role={catalogState === "error" ? "alert" : "status"} className="absolute top-1/2 left-1/2 z-[60] w-[min(90vw,30rem)] -translate-x-1/2 -translate-y-1/2 border border-white/15 bg-background/95 px-5 py-6 text-center text-sm text-text">
          {catalogState === "loading" && <LoadingRing />}
          <p>{catalogState === "loading" ? "Loading the artwork collection…" : catalogState === "error" ? "The exhibition collection is temporarily unavailable." : "No artworks are currently on view."}</p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
            {catalogState === "error" && <button type="button" onClick={() => { setCatalogState("loading"); setCatalogAttempt((attempt) => attempt + 1); }} className="min-h-11 px-3 text-primary underline focus-visible:outline focus-visible:outline-2">Try again</button>}
            <Link href="/exhibition/accessible" className="min-h-11 px-3 inline-flex items-center text-primary underline focus-visible:outline focus-visible:outline-2">2D archive</Link>
            <Link href="/" className="min-h-11 px-3 inline-flex items-center text-text underline focus-visible:outline focus-visible:outline-2">Exit</Link>
          </div>
        </div>
      )}
      {/* R3F Canvas with WebGL Error Boundary */}
      {entered && catalogState === "ready" && (
        <ExhibitionErrorBoundary>
          {!rendered && <GalleryLoading />}
          <GalleryScene
            onReady={() => setRendered(true)}
            thirdPerson={thirdPerson}
            onPlayerReady={playerReady}
            onPlayerError={playerError}
            light={light}
            hd={hd}
            sound={sound}
            artworks={dbArtworks}
            onFocusArtwork={setFocusedArtwork}
            onSelectArtwork={setSelectedArtworkModal}
            isModalOpen={!!selectedArtworkModal}
            useLegacyHall={useLegacyHall}
            prefersReducedMotion={prefersReducedMotion}
            onPointerLockChange={setIsPointerLocked}
          />
        </ExhibitionErrorBoundary>
      )}

      {/* ========== HUD (shown after entering) ========== */}
      {entered && rendered && catalogState === "ready" && (
        <>
          {/* Top Bar with safe-area padding */}
          <div className="absolute top-0 left-0 w-full z-20 bg-gradient-to-b from-black/85 via-black/60 to-transparent p-6 pt-[max(1.5rem,env(safe-area-inset-top))] pl-[max(1.5rem,env(safe-area-inset-left))] pr-[max(1.5rem,env(safe-area-inset-right))] flex justify-between items-start pointer-events-none">
            <div>
              <p className="font-serif text-primary text-xl tracking-[0.1em]">
                Digital Exhibition
              </p>
              <p className="hidden sm:block font-sans text-white/90 text-[11px] tracking-[0.12em] uppercase mt-1">
                {prefersReducedMotion ? "Reduced motion" : "Walk freely · Explore the artworks"}
              </p>
              <Link
                href="/exhibition/accessible"
                className="pointer-events-auto inline-block mt-2 text-[10px] uppercase tracking-widest text-primary/80 hover:text-white border-b border-primary/40 pb-0.5 transition-colors focus:ring-1 focus:ring-primary focus:outline-none"
              >
                Accessible 2D Exhibition &rarr;
              </Link>

              <div className="pointer-events-auto mt-2 flex flex-wrap gap-2">
              {!useLegacyHall && <button aria-pressed={thirdPerson} onClick={e => { toggleView(); e.currentTarget.blur(); }}
                className="min-h-11 border border-primary/40 bg-black/70 px-3 text-xs text-primary">
                {thirdPerson ? "First person" : "Third person"}
              </button>}
              {thirdPerson && playerState === "loading" && <span role="status" className="flex items-center gap-2 bg-black/80 px-3 text-xs text-primary"><span className="size-4 rounded-full border-2 border-t-transparent motion-safe:animate-spin" />Loading player…</span>}
              {playerState === "failed" && <span role="status" className="bg-black/80 p-2 text-sm">Player unavailable. Continue in first person.</span>}
              {!light && <button aria-label="HD graphics" aria-pressed={hd} onClick={e => { setHd(!hd); e.currentTarget.blur(); }}
                className="min-h-11 min-w-11 border border-white/20 bg-black/70 text-xs text-primary aria-pressed:bg-primary aria-pressed:text-black">HD</button>}
              <button aria-label="Footsteps" aria-pressed={sound} onClick={e => {
                setSound(!sound);
                e.currentTarget.blur();
                try { localStorage.setItem("artfolio_steps", sound ? "off" : "on"); } catch { /* Session only. */ }
              }} className="min-h-11 min-w-11 border border-white/20 bg-black/70 text-primary">
                <svg aria-hidden="true" viewBox="0 0 24 24" className="mx-auto size-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 9h4l5-4v14l-5-4H3Z" />
                  <path d={sound ? "M16 8q4 4 0 8M19 5q7 7 0 14" : "M16 9l6 6m0-6-6 6"} />
                </svg>
              </button>
              <button aria-pressed={light} onClick={toggleQuality} className="min-h-11 border border-white/20 bg-black/60 px-3 text-xs text-primary hover:border-primary">Light mode {light ? "on" : "off"}</button>
              <button
                onClick={() => setShowHUD(!showHUD)}
                className="pointer-events-auto min-h-11 px-3.5 py-1.5 font-sans text-[10px] uppercase tracking-widest text-[#a0a0a0] border border-white/10 bg-black/60 rounded-md hover:bg-white/10 active:scale-95 transition-all"
              >
                {showHUD ? "Hide Touch Controls" : "Touch Controls"}
              </button>
              </div>
            </div>

            <div className="flex gap-4 items-center pointer-events-auto">
              {/* Fullscreen Toggle */}
              <button
                onClick={toggleFullscreen}
                className="w-11 h-11 flex items-center justify-center text-[#a0a0a0] hover:text-white transition-colors border border-white/10 hover:border-white/30 bg-black/60 backdrop-blur-sm rounded-md focus:ring-1 focus:ring-primary focus:outline-none"
                aria-label={isFullscreen ? "Exit Fullscreen" : "Enter Fullscreen"}
                title={isFullscreen ? "Exit Fullscreen" : "Enter Fullscreen"}
              >
                {isFullscreen ? (
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
                  </svg>
                ) : (
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
                  </svg>
                )}
              </button>

              {/* Exit Application */}
              <Link
                href="/"
                className="font-sans text-[10px] uppercase tracking-widest text-[#a0a0a0] hover:text-white transition-colors border border-white/10 hover:border-white/30 bg-black/60 backdrop-blur-sm px-5 py-3 rounded-md flex items-center justify-center focus:ring-1 focus:ring-primary focus:outline-none"
              >
                Exit
              </Link>
            </div>
          </div>

          {/* Crosshair */}
          <div className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none">
            <div className="w-1.5 h-1.5 rounded-full bg-white/40 ring-1 ring-white/20"></div>
          </div>

          {/* Walk Hint Popup */}
          <div
            className={`absolute bottom-24 left-4 right-4 md:bottom-8 md:left-8 md:right-auto md:max-w-[42vw] z-40 pointer-events-none transition-opacity duration-300 ${
              showWalkHint && !focusedArtwork && !showHUD && !selectedArtworkModal ? "opacity-100" : "opacity-0"
            }`}
          >
            <div className="bg-black/60 backdrop-blur-md border border-white/10 px-6 py-3 rounded-full flex items-center justify-center gap-3">
              <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>
              <p className="font-sans text-[11px] uppercase tracking-[0.15em] text-white/90 text-center">
                Double-click or tap the floor to walk
              </p>
            </div>
          </div>

          {/* Focused Artwork Proximity Card */}
          {focusedArtwork && !selectedArtworkModal && (
            <div className="absolute bottom-[max(5.5rem,env(safe-area-inset-bottom))] left-4 right-4 sm:left-auto sm:right-8 sm:bottom-8 z-30 sm:max-w-sm p-4 sm:p-5 bg-black/85 backdrop-blur-md border border-primary/40 rounded-xl shadow-2xl animate-in fade-in slide-in-from-bottom-3 pointer-events-auto">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <span className="text-[9px] uppercase tracking-[0.25em] text-primary font-semibold block mb-1">
                    Artwork in Focus
                  </span>
                  <h3 className="font-serif text-white text-base font-normal tracking-wide">
                    {focusedArtwork.title || "Fine Art Piece"}
                  </h3>
                  <p className="font-sans text-[11px] text-white/70 mt-0.5">
                    {focusedArtwork.artist || "Artist unknown"}
                    {focusedArtwork.year ? ` · ${focusedArtwork.year}` : ""}
                  </p>
                  <p className="font-sans text-[10px] text-white/50 mt-1">
                    {[focusedArtwork.medium, focusedArtwork.dimensions].filter(Boolean).join(" · ")}
                  </p>
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between gap-3">
                <button
                  onClick={() => setSelectedArtworkModal(focusedArtwork)}
                  className="px-4 py-2 bg-primary text-[#1a0f00] font-sans text-[10px] uppercase tracking-widest font-bold rounded-lg hover:brightness-110 active:scale-95 transition-all shadow-[0_0_12px_rgba(242,202,80,0.2)] focus:ring-1 focus:ring-primary focus:outline-none min-h-[40px]"
                >
                  Inspect Artwork
                </button>
                <div className="flex items-center gap-2">
                  <span className="hidden sm:inline font-mono text-[9px] text-white/50 border border-white/15 px-1.5 py-0.5 rounded">
                    [E]
                  </span>
                  <Link
                    href={`/artwork/${focusedArtwork.id}`}
                    className="text-[10px] uppercase tracking-widest text-white/60 hover:text-white transition-colors ml-1 p-2 min-h-[40px] flex items-center"
                  >
                    Dossier &rarr;
                  </Link>
                </div>
              </div>
            </div>
          )}

          {/* ========== MOBILE & TABLET TOUCH CONTROLS (Phase 4A) ========== */}
          <MobileControls
            isModalOpen={!!selectedArtworkModal}
            onInspectArtwork={() => {
              if (focusedArtwork) setSelectedArtworkModal(focusedArtwork);
            }}
            hasArtworkInFocus={!!focusedArtwork}
            forceShowControls={showHUD}
          />

          {/* Desktop Navigation Hints & Explicit Look Control */}
          {!selectedArtworkModal && !showHUD && (
            <div className="absolute bottom-8 right-8 z-30 hidden md:flex flex-col items-end gap-2">
              {!isPointerLocked ? (
                <button
                  type="button"
                  onClick={enterMouseLook}
                  className="pointer-events-auto px-4 py-2 font-sans text-[11px] uppercase tracking-widest text-[#d4af37] border border-[#d4af37]/50 bg-black/80 backdrop-blur-md rounded-lg hover:bg-[#d4af37]/15 hover:border-[#f2ca50] active:scale-95 transition-all shadow-[0_0_15px_rgba(212,175,55,0.25)] flex items-center gap-2 group cursor-pointer focus:ring-1 focus:ring-primary focus:outline-none"
                  aria-label="Click to look around with mouse"
                >
                  <span className="w-2 h-2 rounded-full bg-[#f2ca50] animate-pulse group-hover:scale-125 transition-transform" />
                  <span>Click to look around</span>
                  <span className="font-mono text-[9px] text-white/50 border border-white/20 px-1 py-0.5 rounded">
                    ESC to exit
                  </span>
                </button>
              ) : (
                <div className="font-mono text-[10px] text-white/70 tracking-wider bg-black/60 backdrop-blur-sm px-3 py-1.5 rounded border border-white/10 pointer-events-none">
                  Mouse Look active · Press <span className="text-[#f2ca50]">ESC</span> to release cursor
                </div>
              )}
              <div className="font-mono text-[11px] text-white/90 bg-black/70 px-3 py-2 tracking-wide pointer-events-none">
                WASD / Arrows to Walk · Space to Jump · Shift to Sprint
              </div>
            </div>
          )}
        </>
      )}

      {/* ========== ENTRY OVERLAY ========== */}
      {!entered && catalogState === "ready" && (
        <div className="absolute inset-0 z-40 overflow-y-auto bg-[radial-gradient(ellipse_at_50%_20%,#29241e,#0d0d0d_70%)] px-6 text-center">
          <div className="mx-auto flex min-h-full max-w-xl flex-col items-center justify-center py-12">
          <span className="mb-6 border-b border-primary/50 pb-3 text-[11px] uppercase tracking-[0.36em] text-primary">Artfolio</span>
          <h1 className="font-serif text-4xl tracking-tight text-text sm:text-6xl">Digital Exhibition</h1>
          <p className="mt-5 max-w-sm text-sm leading-7 text-muted">Walk with the arrow keys or joystick. Drag to look around. Select a work for a closer view.</p>
          {!useLegacyHall && <div role="group" aria-label="Camera view" className="mt-7 flex border border-primary/40">
            {["First person", "Third person"].map((title,i) => <button key={title} type="button"
              aria-pressed={thirdPerson === Boolean(i)} onClick={() => setThirdPerson(Boolean(i))}
              className="min-h-11 px-5 text-sm text-text aria-pressed:bg-primary aria-pressed:text-black">{title}</button>)}
          </div>}
          <label className="my-6 flex cursor-pointer items-center gap-4 border-y border-white/15 py-5 text-left">
            <input type="checkbox" className="size-5 shrink-0 accent-primary" checked={light} onChange={toggleQuality} />
            <span className="text-sm text-text">Light mode<span className="mt-1 block text-xs leading-5 text-muted">Skip background visitors and use smaller artwork previews.</span></span>
          </label>
          <div className="flex flex-col sm:flex-row gap-4 mb-[env(safe-area-inset-bottom)]">
            <button
              onFocus={() => { void loadGallery().catch(() => {}); }}
              onPointerEnter={() => { void loadGallery().catch(() => {}); }}
              onClick={completeOnboarding}
              className="px-8 py-3.5 bg-primary text-[#1a0f00] font-sans uppercase tracking-[0.15em] text-[11px] font-bold hover:brightness-110 active:scale-95 transition-all shadow-[0_0_20px_rgba(242,202,80,0.15)] min-h-[44px]"
            >
              Enter Exhibition
            </button>
            <Link
              href="/exhibition/accessible"
              className="px-8 py-3.5 bg-transparent text-white/70 font-sans uppercase tracking-[0.15em] text-[11px] hover:text-white border border-white/20 active:scale-95 hover:bg-white/5 transition-all text-center flex items-center justify-center min-h-[44px]"
            >
              View in 2D &rarr;
            </Link>
          </div>
          <Link href="/" className="mt-8 py-3 text-sm text-muted underline underline-offset-4 hover:text-primary">Back to Artfolio</Link>
          </div>
        </div>
      )}

      {/* ========== ARTWORK DETAIL MODAL (Phase 3) ========== */}
      <ArtworkDetailModal
        artwork={selectedArtworkModal}
        isOpen={!!selectedArtworkModal}
        onClose={() => setSelectedArtworkModal(null)}
        prefersReducedMotion={prefersReducedMotion}
      />
    </div>
  );
}
