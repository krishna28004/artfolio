"use client";

import React, { useMemo, useRef, useState, Suspense } from "react";
import { useTexture } from "@react-three/drei";
import { AssetBoundary } from "./AssetBoundary";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { calculateFrameDimensions, FrameDimensions } from "@/features/artwork/utils/exhibition-validation";

export interface ArtworkFrameProps {
  hd?: boolean;
  id?: string;
  title?: string;
  url: string;
  position: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number];
  onSelect?: () => void;
}

function ArtworkFrameFallback({
  frameWidth = 1.48,
  frameHeight = 1.88,
  matWidth = 1.40,
  matHeight = 1.80,
  artWidth = 1.20,
  artHeight = 1.60,
}: Partial<FrameDimensions>) {
  return (
    <>
      {/* Outer Wooden Frame */}
      <mesh position={[0, 0, 0]}>
        <boxGeometry args={[frameWidth, frameHeight, 0.05]} />
        <meshStandardMaterial color="#111111" roughness={0.9} />
      </mesh>

      <mesh position={[0, 0, .0255]}>
        <planeGeometry args={[matWidth + .021, matHeight + .021]} />
        <meshStandardMaterial color="#c7a46a" metalness={.28} roughness={.45} />
      </mesh>
      {/* Inner White Matting */}
      <mesh position={[0, 0, 0.026]}>
        <planeGeometry args={[matWidth, matHeight]} />
        <meshStandardMaterial color="#f5f5f3" roughness={0.95} />
      </mesh>

      {/* Canvas Placeholder */}
      <mesh position={[0, 0, 0.028]}>
        <planeGeometry args={[artWidth, artHeight]} />
        <meshStandardMaterial color="#1a1a1a" roughness={0.8} />
      </mesh>
    </>
  );
}

function ArtworkFrameContent({
  url,
  maxAnisotropy,
}: {
  url: string;
  maxAnisotropy: number;
}) {
  const texture = useTexture(url, (loaded) => {
    if (loaded instanceof THREE.Texture) {
      loaded.colorSpace = THREE.SRGBColorSpace;
      loaded.minFilter = THREE.LinearMipmapLinearFilter;
      loaded.magFilter = THREE.LinearFilter;
      loaded.anisotropy = maxAnisotropy;
      loaded.generateMipmaps = true;
      loaded.needsUpdate = true;
    }
  });

  const dims = useMemo(() => {
    const img = texture?.image as { width?: number; height?: number } | undefined;
    return calculateFrameDimensions(img?.width, img?.height, 1.6, 0.10, 0.04);
  }, [texture]);
  const { matWidth, matHeight } = dims;

  return (
    <>
      {/* Outer Wooden Frame (Sized accurately to image aspect ratio) */}
      <mesh position={[0, 0, 0]}>
        <boxGeometry args={[dims.frameWidth, dims.frameHeight, 0.05]} />
        <meshStandardMaterial color="#37251c" roughness={0.55} metalness={0.13} />
      </mesh>

      <mesh position={[0, 0, .0255]}>
        <planeGeometry args={[matWidth + .021, matHeight + .021]} />
        <meshStandardMaterial color="#c7a46a" metalness={.28} roughness={.45} />
      </mesh>
      {/* Inner White Matting */}
      <mesh position={[0, 0, 0.026]}>
        <planeGeometry args={[dims.matWidth, dims.matHeight]} />
        <meshStandardMaterial color="#f7f5f0" roughness={0.95} />
      </mesh>

      {/* Canvas Artwork with Original Aspect Ratio */}
      <mesh position={[0, 0, 0.028]}>
        <planeGeometry args={[dims.artWidth, dims.artHeight]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
    </>
  );
}

export function ArtworkFrame({
  url,
  hd = false,
  position,
  rotation = [0, 0, 0],
  scale = [1, 1, 1],
  onSelect,
}: ArtworkFrameProps) {
  const { gl } = useThree();
  const [nearby, setNearby] = useState(false);
  const lastCheck = useRef(-1);
  useFrame(({ camera, clock }) => {
    if (nearby || clock.elapsedTime - lastCheck.current < 0.4) return;
    lastCheck.current = clock.elapsedTime;
    const dx = camera.position.x - position[0];
    const dz = camera.position.z - position[2];
    const radius = hd ? 28 : 19;
    if (dx * dx + dz * dz < radius * radius) setNearby(true);
  });
  const maxAnisotropy = useMemo(
    () => Math.min(gl.capabilities.getMaxAnisotropy(), 8),
    [gl]
  );

  const handleClick = React.useCallback(
    (e: { stopPropagation: () => void }) => {
      e.stopPropagation();
      onSelect?.();
    },
    [onSelect]
  );

  const handlePointerOver = React.useCallback(
    (e: { stopPropagation: () => void }) => {
      if (onSelect) {
        e.stopPropagation();
        document.body.style.cursor = "pointer";
      }
    },
    [onSelect]
  );

  const handlePointerOut = React.useCallback(() => {
    if (onSelect) {
      document.body.style.cursor = "auto";
    }
  }, [onSelect]);

  return (
    <group
      position={position}
      rotation={rotation}
      scale={scale}
      onClick={onSelect ? handleClick : undefined}
      onPointerOver={onSelect ? handlePointerOver : undefined}
      onPointerOut={onSelect ? handlePointerOut : undefined}
    >
      {nearby ? (
        <AssetBoundary key={url} fallback={<ArtworkFrameFallback />}>
          <Suspense fallback={<ArtworkFrameFallback />}>
            <ArtworkFrameContent url={url} maxAnisotropy={maxAnisotropy} />
          </Suspense>
        </AssetBoundary>
      ) : <ArtworkFrameFallback />}
    </group>
  );
}
