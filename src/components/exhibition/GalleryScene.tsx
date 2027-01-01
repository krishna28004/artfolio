"use client";

import React, { Suspense, useCallback, useMemo } from "react";
import { Canvas, ThreeEvent, useFrame } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import * as THREE from "three";

import { Footsteps } from "./Footsteps";
import { Player } from "./Player";
import { AssetBoundary } from "./AssetBoundary";
import { EntranceReliefs } from "./EntranceReliefs";
import { Room } from "./Room";
import { Lights } from "./Lights";
import { Controls, walkToTarget, type PlayerPose } from "./Controls";
import { ArtworkFrame } from "./ArtworkFrame";
import { Plant, Bench, GalleryVisitor, CatalogTable } from "./Props";
import { StaticBatch } from "./museum/StaticBatch";
import { MuseumShell } from "./museum/MuseumShell";
import { MUSEUM_CONFIG, MUSEUM_DECOR } from "./config/museum.config";
import { clampToWalkableBounds, VISITOR_BOUNDS } from "@/features/artwork/utils/exhibition-validation";


export interface GalleryArtwork {
  id: string;
  title?: string;
  artist?: string;
  year?: number;
  description?: string;
  medium?: string;
  dimensions?: string;
  price?: number;
  isAvailable?: boolean;
  catalogPlacement?: boolean;
  url: string;
  previewUrl?: string;
  position: [number, number, number];
  rotation?: [number, number, number];
}

/**
 * Legacy single-room hall artwork coordinates (50m x 80m space).
 * Preserved for full recovery via useLegacyHall feature flag.
 */
export const ARTWORKS: GalleryArtwork[] = [
  // Left Wall (West) — spaced along Z axis
  {
    id: "luminous-veil",
    title: "Luminous Veil",
    artist: "Krishna Kumar",
    year: 2024,
    medium: "Pencil on Paper",
    dimensions: "A3 Sheet",
    url: "/images/artworks/exhibition/luminous-veil.jpg",
    position: [-24.92, 2.1, -28],
    rotation: [0, Math.PI / 2, 0],
  },
  {
    id: "sovereign-gaze",
    title: "Sovereign Gaze",
    artist: "Krishna Kumar",
    year: 2024,
    medium: "Pencil on Paper",
    dimensions: "A3 Sheet",
    url: "/images/artworks/exhibition/sovereign-gaze.jpg",
    position: [-24.92, 2.1, -12],
    rotation: [0, Math.PI / 2, 0],
  },
  {
    id: "monsoon-child",
    title: "Monsoon Child",
    artist: "Krishna Kumar",
    year: 2024,
    medium: "Pencil on Paper",
    dimensions: "A3 Sheet",
    url: "/images/artworks/exhibition/monsoon-child.jpg",
    position: [-24.92, 2.1, 4],
    rotation: [0, Math.PI / 2, 0],
  },
  {
    id: "tears-in-the-rain",
    title: "Tears in the Rain",
    artist: "Krishna Kumar",
    year: 2024,
    medium: "Pencil on Paper",
    dimensions: "A3 Sheet",
    url: "/images/artworks/exhibition/tears-in-the-rain.jpg",
    position: [-24.92, 2.1, 20],
    rotation: [0, Math.PI / 2, 0],
  },

  // Right Wall (East)
  {
    id: "the-dreamer",
    title: "The Dreamer",
    artist: "Krishna Kumar",
    year: 2024,
    medium: "Pencil on Paper",
    dimensions: "A3 Sheet",
    url: "/images/artworks/exhibition/the-dreamer.jpg",
    position: [24.92, 2.1, -28],
    rotation: [0, -Math.PI / 2, 0],
  },
  {
    id: "behind-the-lens",
    title: "Behind the Lens",
    artist: "Krishna Kumar",
    year: 2024,
    medium: "Pencil on Paper",
    dimensions: "A3 Sheet",
    url: "/images/artworks/exhibition/behind-the-lens.jpg",
    position: [24.92, 2.1, -12],
    rotation: [0, -Math.PI / 2, 0],
  },
  {
    id: "radiant-spirit",
    title: "Radiant Spirit",
    artist: "Krishna Kumar",
    year: 2024,
    medium: "Pencil on Paper",
    dimensions: "A3 Sheet",
    url: "/images/artworks/exhibition/radiant-spirit.jpg",
    position: [24.92, 2.1, 4],
    rotation: [0, -Math.PI / 2, 0],
  },
  {
    id: "chrome-elegy",
    title: "Chrome Elegy",
    artist: "Krishna Kumar",
    year: 2024,
    medium: "Pencil on Paper",
    dimensions: "A3 Sheet",
    url: "/images/artworks/exhibition/chrome-elegy.jpg",
    position: [24.92, 2.1, 20],
    rotation: [0, -Math.PI / 2, 0],
  },

  // Back Wall (North)
  {
    id: "the-curious-mr-bean",
    title: "The Curious Mr. Bean",
    artist: "Krishna Kumar",
    year: 2024,
    medium: "Pencil on Paper",
    dimensions: "A3 Sheet",
    url: "/images/artworks/exhibition/the-curious-mr-bean.jpg",
    position: [-10, 2.1, -39.92],
    rotation: [0, 0, 0],
  },
  {
    id: "sorcerer-supreme",
    title: "Sorcerer Supreme",
    artist: "Krishna Kumar",
    year: 2024,
    medium: "Pencil on Paper",
    dimensions: "A3 Sheet",
    url: "/images/artworks/exhibition/sorcerer-supreme.jpg",
    position: [10, 2.1, -39.92],
    rotation: [0, 0, 0],
  },
];

/**
 * Multi-Room Museum Shell Artwork Coordinates.
 * Maps the 10 artworks to their designated slots across the 6 galleries in museum.config.ts.
 */
export const MUSEUM_ARTWORKS: GalleryArtwork[] = [
  // 1. Featured Sanctuary Apex Slot (Room 6 — Crown Jewel Showcase)
  {
    id: "sorcerer-supreme",
    title: "Sorcerer Supreme",
    artist: "Krishna Kumar",
    year: 2024,
    medium: "Pencil on Paper",
    dimensions: "A3 Sheet",
    url: "/images/artworks/exhibition/sorcerer-supreme.jpg",
    position: [0, 1.8, -35.85],
    rotation: [0, 0, 0],
  },
  // 2. Grand Entrance Gallery (Room 1 — Orientation & Welcome)
  {
    id: "the-curious-mr-bean",
    title: "The Curious Mr. Bean",
    artist: "Krishna Kumar",
    year: 2024,
    medium: "Pencil on Paper",
    dimensions: "A3 Sheet",
    url: "/images/artworks/exhibition/the-curious-mr-bean.jpg",
    position: [-7.85, 1.6, 24],
    rotation: [0, Math.PI / 2, 0],
  },
  // 3. Main Exhibition Hall (Room 2 — West Wall Slot 1)
  {
    id: "luminous-veil",
    title: "Luminous Veil",
    artist: "Krishna Kumar",
    year: 2024,
    medium: "Pencil on Paper",
    dimensions: "A3 Sheet",
    url: "/images/artworks/exhibition/luminous-veil.jpg",
    position: [-9.85, 1.6, 12],
    rotation: [0, Math.PI / 2, 0],
  },
  // 4. Main Exhibition Hall (Room 2 — West Wall Slot 2)
  {
    id: "sovereign-gaze",
    title: "Sovereign Gaze",
    artist: "Krishna Kumar",
    year: 2024,
    medium: "Pencil on Paper",
    dimensions: "A3 Sheet",
    url: "/images/artworks/exhibition/sovereign-gaze.jpg",
    position: [-9.85, 1.6, 0],
    rotation: [0, Math.PI / 2, 0],
  },
  // 5. Main Exhibition Hall (Room 2 — East Wall Slot 1)
  {
    id: "the-dreamer",
    title: "The Dreamer",
    artist: "Krishna Kumar",
    year: 2024,
    medium: "Pencil on Paper",
    dimensions: "A3 Sheet",
    url: "/images/artworks/exhibition/the-dreamer.jpg",
    position: [9.85, 1.6, 12],
    rotation: [0, -Math.PI / 2, 0],
  },
  // 6. Main Exhibition Hall (Room 2 — East Wall Slot 2)
  {
    id: "behind-the-lens",
    title: "Behind the Lens",
    artist: "Krishna Kumar",
    year: 2024,
    medium: "Pencil on Paper",
    dimensions: "A3 Sheet",
    url: "/images/artworks/exhibition/behind-the-lens.jpg",
    position: [9.85, 1.6, 0],
    rotation: [0, -Math.PI / 2, 0],
  },
  // 7. West Gallery (Room 3 — Graphite Realism Salon Slot 1)
  {
    id: "monsoon-child",
    title: "Monsoon Child",
    artist: "Krishna Kumar",
    year: 2024,
    medium: "Pencil on Paper",
    dimensions: "A3 Sheet",
    url: "/images/artworks/exhibition/monsoon-child.jpg",
    position: [-25.85, 1.6, 3],
    rotation: [0, Math.PI / 2, 0],
  },
  // 8. West Gallery (Room 3 — Graphite Realism Salon Slot 2)
  {
    id: "tears-in-the-rain",
    title: "Tears in the Rain",
    artist: "Krishna Kumar",
    year: 2024,
    medium: "Pencil on Paper",
    dimensions: "A3 Sheet",
    url: "/images/artworks/exhibition/tears-in-the-rain.jpg",
    position: [-25.85, 1.6, 9],
    rotation: [0, Math.PI / 2, 0],
  },
  // 9. East Wing (Room 4 — Master Portraiture Salon Slot 1)
  {
    id: "radiant-spirit",
    title: "Radiant Spirit",
    artist: "Krishna Kumar",
    year: 2024,
    medium: "Pencil on Paper",
    dimensions: "A3 Sheet",
    url: "/images/artworks/exhibition/radiant-spirit.jpg",
    position: [25.85, 1.6, 3],
    rotation: [0, -Math.PI / 2, 0],
  },
  // 10. East Wing (Room 4 — Master Portraiture Salon Slot 2)
  {
    id: "chrome-elegy",
    title: "Chrome Elegy",
    artist: "Krishna Kumar",
    year: 2024,
    medium: "Pencil on Paper",
    dimensions: "A3 Sheet",
    url: "/images/artworks/exhibition/chrome-elegy.jpg",
    position: [25.85, 1.6, 11],
    rotation: [0, -Math.PI / 2, 0],
  },
];

/* The clickable floor plane that handles double-click walk-to and mobile taps */
function WalkableFloor() {
  const tapState = React.useRef({ time: 0, x: 0, y: 0 });

  const triggerWalkTo = useCallback((point: THREE.Vector3) => {
    const clamped = clampToWalkableBounds(point.x, point.z);
    walkToTarget.x = clamped.x;
    walkToTarget.z = clamped.z;
    walkToTarget.active = true;
  }, []);

  const handlePointerDown = useCallback((e: ThreeEvent<PointerEvent>) => {
    tapState.current = { time: Date.now(), x: e.clientX, y: e.clientY };
  }, []);

  const handlePointerUp = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      const { time, x, y } = tapState.current;
      const timeDiff = Date.now() - time;
      const distSq = Math.pow(e.clientX - x, 2) + Math.pow(e.clientY - y, 2);

      // On mobile / touch screens, a quick tap (< 300ms, < 20px drag) initiates walking
      if (e.pointerType === "touch" && timeDiff < 300 && distSq < 400) {
        e.stopPropagation();
        triggerWalkTo(e.point as THREE.Vector3);
      }
    },
    [triggerWalkTo]
  );

  const handleDoubleClick = useCallback(
    (e: ThreeEvent<MouseEvent>) => {
      // On desktop, double-click reliably initiates walking without single-click conflicts
      e.stopPropagation();
      triggerWalkTo(e.point as THREE.Vector3);
    },
    [triggerWalkTo]
  );

  return (
    <mesh
      rotation={[-Math.PI / 2, 0, 0]}
      position={[0, 0.01, 0]}
      onDoubleClick={handleDoubleClick}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      visible={false}
    >
      <planeGeometry args={[60, 80]} />
      <meshBasicMaterial transparent opacity={0} />
    </mesh>
  );
}

function FirstFrame({ ready }: { ready?: () => void }) {
  const sent = React.useRef(false);
  useFrame(() => {
    if (!sent.current && ready) {
      sent.current = true;
      requestAnimationFrame(ready);
    }
  });
  return null;
}

export interface GallerySceneProps {
  onReady?: () => void;
  thirdPerson?: boolean;
  onPlayerReady?: () => void;
  onPlayerError?: () => void;
  light?: boolean;
  hd?: boolean;
  sound?: boolean;
  artworks?: GalleryArtwork[];
  onFocusArtwork?: (art: GalleryArtwork | null) => void;
  onSelectArtwork?: (art: GalleryArtwork) => void;
  isModalOpen?: boolean;
  useLegacyHall?: boolean;
  prefersReducedMotion?: boolean;
  onPointerLockChange?: (locked: boolean) => void;
}

function getExhibitionQualityCap() {
  if (typeof window === "undefined") return 1;
  const nav = window.navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  if (nav.connection?.saveData || (nav.hardwareConcurrency ?? 8) <= 4 || (nav.deviceMemory ?? 8) <= 4) return 0.85;
  return Math.min(window.devicePixelRatio || 1, 1.5, Math.max(1, Math.sqrt(2800000 / (window.innerWidth * window.innerHeight))));
}

export function GalleryScene({
  light = false, hd = false, sound = true, onReady, thirdPerson, onPlayerReady, onPlayerError,
  artworks,
  onFocusArtwork,
  onSelectArtwork,
  isModalOpen = false,
  useLegacyHall = false,
  prefersReducedMotion = false,
  onPointerLockChange,
}: GallerySceneProps = {}) {
  const [limited, setLimited] = React.useState(false);
  const [pixels, setPixels] = React.useState(() => window.innerWidth * window.innerHeight);
  React.useEffect(() => {
    const resize = () => setPixels(window.innerWidth * window.innerHeight);
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  const cap = getExhibitionQualityCap();
  const dpr = hd ? Math.min(2, Math.max(1.35, window.devicePixelRatio), Math.max(1, Math.sqrt(4200000 / pixels)))
    : light ? (limited ? .55 : .72) : limited ? Math.min(cap, .9) : cap;

  // Map incoming artworks to appropriate gallery slot positions and merge metadata
  const displayArtworks = useMemo(() => {


    if (useLegacyHall) {
      const baseList = artworks || [];
      return baseList.map((art) => {

        return {
          ...art,
          description: art.description,
          price: art.price,
          isAvailable: art.isAvailable,
          medium: art.medium,
          dimensions: art.dimensions,
        };
      });
    }

    // In Museum Shell mode, assign artworks to configured museum slots
    const baseList = artworks || [];
    const museumPosMap = new Map<string, GalleryArtwork>(
      MUSEUM_ARTWORKS.map((m) => [m.id, m])
    );

    return baseList.map((art) => {
      const slotMatch = art.catalogPlacement ? undefined : museumPosMap.get(art.id);

      return {
        ...art,
        description: art.description,
        price: art.price,
        isAvailable: art.isAvailable,
        medium: art.medium,
        dimensions: art.dimensions,
        position: slotMatch ? slotMatch.position : art.position,
        rotation: slotMatch ? slotMatch.rotation : art.rotation,
      };
    });
  }, [artworks, useLegacyHall]);

  const playerPoseRef = React.useRef<PlayerPose | null>(null);
  const initialSpawn = useMemo<[number, number, number]>(() => useLegacyHall
    ? [0, 1.6, 18]
    : [0, 1.65, 27], [useLegacyHall]);
  const cameraOptions = useMemo(() => ({ position: initialSpawn, fov: 60 }), [initialSpawn]);

  const movementBoundary = useLegacyHall
    ? VISITOR_BOUNDS
    : { minX: -25.5, maxX: 25.5, minZ: -35.5, maxZ: 29.5 };

  return (
    <Canvas
      camera={cameraOptions}
      dpr={dpr}
      gl={{ antialias: !light && getExhibitionQualityCap() >= 1, powerPreference: light ? "low-power" : "high-performance", stencil: false }}
      className="w-full h-full bg-[#080808]"
    >
      {!hd && <PerformanceMonitor
        key={light ? "light" : "auto"}
        flipflops={2}
        onFallback={() => setLimited(true)}
        onIncline={() => setLimited(false)}
        onDecline={() => setLimited(true)}
      />}
      <Controls
        artworks={displayArtworks}
        onFocusArtwork={onFocusArtwork}
        initialPosition={initialSpawn}
        playerPoseRef={playerPoseRef}
        boundary={movementBoundary}
        useLegacyHall={useLegacyHall}
        prefersReducedMotion={prefersReducedMotion}
        onPointerLockChange={onPointerLockChange}
        isModalOpen={isModalOpen}
      />
      {sound && <Footsteps pose={playerPoseRef} paused={isModalOpen} />}
      {thirdPerson && !useLegacyHall && onPlayerReady &&
        <AssetBoundary onFailure={onPlayerError}><Suspense fallback={null}>
          <Player pose={playerPoseRef} paused={isModalOpen} reduced={prefersReducedMotion} onReady={onPlayerReady} />
        </Suspense></AssetBoundary>}
      <Suspense fallback={null}>
        <FirstFrame ready={onReady} />
        <color attach="background" args={["#080808"]} />

        {/* 1. ARCHITECTURAL SHELL */}
        {useLegacyHall ? (
          <>
            <Lights />
            <Room />
          </>
        ) : (
          <><StaticBatch><MuseumShell /></StaticBatch><EntranceReliefs /></>
        )}

        {/* 2. CONTROLS & CAMERA */}
        <WalkableFloor />

        {/* 3. GALLERY ARTWORKS (Placed in configured slots) */}
        {displayArtworks.map((art, i) => (
          <group key={`art-group-${art.id || i}`}>
            <ArtworkFrame
              {...art}
              hd={hd}
              url={light && art.previewUrl ? art.previewUrl : art.url}
              onSelect={onSelectArtwork ? () => onSelectArtwork(art) : undefined}
            />
          </group>
        ))}

        {/* 5. ENVIRONMENTAL ACCENTS & BENCHES */}
        {useLegacyHall ? (
          <>
            <Plant position={[-22, 0, -35]} />
            <Plant position={[22, 0, -35]} />
            <Plant position={[-22, 0, 35]} />
            <Plant position={[22, 0, 35]} />
            <Plant position={[0, 0, -38]} />

            <Bench position={[0, 0, -15]} rotation={[0, 0, 0]} />
            <Bench position={[0, 0, 10]} rotation={[0, Math.PI, 0]} />

            {!light && <><GalleryVisitor position={[18, 0, 10]} rotation={[0, -Math.PI / 2, 0]} pose="reflecting" reducedMotion={prefersReducedMotion} />
            <GalleryVisitor position={[-5, 0, -35]} rotation={[0, 0, 0]} pose="relaxed" reducedMotion={prefersReducedMotion} /></>}
          </>
        ) : (
          <>
            <StaticBatch>
            <Bench position={[0, 0, 6]} rotation={[0, 0, 0]} />
            <Bench position={[-18, 0, 6]} rotation={[0, 0, 0]} />
            <Bench position={[18, 0, 6]} rotation={[0, 0, 0]} />
            <Bench position={[0, 0, -26]} rotation={[0, 0, 0]} />
            {MUSEUM_DECOR.tables.map((table) => (
              <CatalogTable key={table.id} position={table.position} rotation={[0, table.yaw, 0]} />
            ))}

            {MUSEUM_DECOR.plants.map((plant) => (
              <Plant key={plant.id} position={plant.position} rotation={[0, plant.yaw, 0]} species={plant.species} />
            ))}
            </StaticBatch>
            {!light && MUSEUM_DECOR.visitors.map((visitor) => {
              const target = MUSEUM_CONFIG.artworkSlots.find((slot) => slot.id === visitor.targetSlotId);
              // A curator may leave a wall empty. Never place someone facing a blank wall.
              if (!target || !displayArtworks.some(({ position }) =>
                Math.abs(position[0] - target.position[0]) < 0.15 &&
                Math.abs(position[2] - target.position[2]) < 0.15
              )) return null;
              const yaw = Math.atan2(visitor.position[0] - target.position[0], visitor.position[2] - target.position[2]);
              return <GalleryVisitor key={visitor.id} position={visitor.position} rotation={[0, yaw, 0]} pose={visitor.pose} reducedMotion={prefersReducedMotion} />;
            })}
          </>
        )}
      </Suspense>
    </Canvas>
  );
}
