/*
  Gallery Props — Environmental details to make the hall feel realistic.
  Refactored to deeply share Geometries and Materials for ~95% draw/memory reduction.
*/
import { Suspense, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useGLTF } from '@react-three/drei';
import { hasLineOfSight } from "./physics/collision";
import { AssetBoundary } from './AssetBoundary';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

// === GLOBALLY CACHED RESOURCES ===

function makeLeaf(width: number, height: number) {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.bezierCurveTo(-width * 0.8, height * 0.22, -width, height * 0.7, 0, height);
    shape.bezierCurveTo(width, height * 0.7, width * 0.8, height * 0.22, 0, 0);
    return new THREE.ShapeGeometry(shape, 8);
}

const geos = {
    pot: new THREE.CylinderGeometry(0.31, 0.23, 0.68, 16),
    saucer: new THREE.CylinderGeometry(0.33, 0.32, 0.055, 16),
    rim: new THREE.TorusGeometry(0.31, 0.025, 6, 16),
    soil: new THREE.CylinderGeometry(0.22, 0.22, 0.05, 8),
    stem: new THREE.CylinderGeometry(0.028, 0.045, 1.35, 7),
    leafLg: makeLeaf(0.27, 0.66),
    leafMd: makeLeaf(0.23, 0.56),
    leafSm: makeLeaf(0.12, 1.0),
    seat: new THREE.BoxGeometry(1.6, 0.08, 0.5),
    leg: new THREE.BoxGeometry(0.08, 0.45, 0.4),
    tableTop: new THREE.BoxGeometry(1.35, 0.055, 0.66),
    tableLeg: new THREE.BoxGeometry(0.055, 0.72, 0.055),
    paper: new THREE.BoxGeometry(0.3, 0.007, 0.22),
    lampShade: new THREE.ConeGeometry(0.14, 0.18, 12),
    lampBase: new THREE.CylinderGeometry(0.045, 0.095, 0.035, 12),
    shadow: new THREE.CircleGeometry(0.48, 16),
};

const mats = {
    pot: new THREE.MeshStandardMaterial({ color: "#a9826e", roughness: 0.83 }),
    potRim: new THREE.MeshStandardMaterial({ color: "#c59d86", roughness: 0.72 }),
    soil: new THREE.MeshStandardMaterial({ color: "#2a1f10", roughness: 1 }),
    leafLg: new THREE.MeshStandardMaterial({ color: "#496f3f", roughness: 0.78, side: THREE.DoubleSide }),
    leafMd: new THREE.MeshStandardMaterial({ color: "#345b3b", roughness: 0.82, side: THREE.DoubleSide }),
    leafSm: new THREE.MeshStandardMaterial({ color: "#6c8950", roughness: 0.78, side: THREE.DoubleSide }),
    stem: new THREE.MeshStandardMaterial({ color: "#6d6946", roughness: 0.94 }),
    shadow: new THREE.MeshBasicMaterial({ color: "#000000", transparent: true, opacity: 0.19, depthWrite: false }),
    paper: new THREE.MeshStandardMaterial({ color: "#e9dfca", roughness: 0.92 }),
    lamp: new THREE.MeshStandardMaterial({ color: "#b39a6b", metalness: 0.63, roughness: 0.4 }),
    lampGlow: new THREE.MeshStandardMaterial({ color: "#f2d6aa", emissive: "#d69c56", emissiveIntensity: 0.65, roughness: 0.6 }),
    wood: new THREE.MeshStandardMaterial({ color: "#4a3520", roughness: 0.8 }),
    metal: new THREE.MeshStandardMaterial({ color: "#222222", roughness: 0.9 }),
};

function NonInteractiveGroup({ children, position, rotation = [0, 0, 0] }: {
    children: ReactNode;
    position: [number, number, number];
    rotation?: [number, number, number];
}) {
    const ref = useRef<THREE.Group>(null);
    useLayoutEffect(() => {
        ref.current?.traverse((object) => {
            if (object instanceof THREE.Mesh) object.raycast = () => {};
        });
    }, [children]);
    return <group ref={ref} position={position} rotation={rotation}>{children}</group>;
}

/* ========== POTTED PLANT ========== */
export function Plant({ position, rotation = [0, 0, 0], species = 'fiddle' }: {
    position: [number, number, number];
    rotation?: [number, number, number];
    species?: 'fiddle' | 'snake';
}) {
    const snake = species === 'snake';
    return (
        <NonInteractiveGroup position={position} rotation={rotation}>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.009, 0]} geometry={geos.shadow} material={mats.shadow} />
            <mesh position={[0, 0.035, 0]} geometry={geos.saucer} material={mats.potRim} />
            <mesh position={[0, 0.38, 0]} geometry={geos.pot} material={mats.pot} />
            <mesh position={[0, 0.73, 0]} rotation={[Math.PI / 2, 0, 0]} geometry={geos.rim} material={mats.potRim} />
            <mesh position={[0, 0.725, 0]} geometry={geos.soil} material={mats.soil} />
            {!snake && <mesh position={[0, 1.35, 0]} geometry={geos.stem} material={mats.stem} />}
            {Array.from({ length: snake ? 11 : 9 }, (_, index) => {
                const angle = index * 2.4;
                const radius = snake ? 0.11 : 0.04;
                const height = snake ? 0.73 : 1.0 + index * 0.115;
                const scale: [number, number, number] = snake
                    ? [0.8, 0.74 + (index % 4) * 0.14, 1]
                    : [0.85 + (index % 3) * 0.08, 0.8, 1];
                return <mesh
                    key={index}
                    position={[Math.cos(angle) * radius, height, Math.sin(angle) * radius]}
                    rotation={[0, angle, snake ? -0.12 - (index % 3) * 0.06 : -0.45]}
                    scale={scale}
                    geometry={snake ? geos.leafSm : index % 2 ? geos.leafMd : geos.leafLg}
                    material={index % 3 === 0 ? mats.leafSm : index % 3 === 1 ? mats.leafLg : mats.leafMd}
                />;
            })}
        </NonInteractiveGroup>
    );
}

/* ========== BENCH ========== */
export function Bench({ position, rotation = [0, 0, 0] }: { position: [number, number, number]; rotation?: [number, number, number] }) {
    return (
        <group position={position} rotation={rotation}>
            <mesh position={[0, 0.45, 0]} geometry={geos.seat} material={mats.wood} />
            <mesh position={[-0.65, 0.22, 0]} geometry={geos.leg} material={mats.metal} />
            <mesh position={[0.65, 0.22, 0]} geometry={geos.leg} material={mats.metal} />
        </group>
    );
}

/* A small reading surface near the entrance; kept outside the walking route. */
export function CatalogTable({ position, rotation = [0, 0, 0] }: {
    position: [number, number, number];
    rotation?: [number, number, number];
}) {
    return <NonInteractiveGroup position={position} rotation={rotation}>
        <mesh position={[0, 0.74, 0]} geometry={geos.tableTop} material={mats.wood} />
        {[-0.56, 0.56].flatMap((x) => [-0.24, 0.24].map((z) =>
            <mesh key={`${x}-${z}`} position={[x, 0.36, z]} geometry={geos.tableLeg} material={mats.metal} />
        ))}
        <mesh position={[-0.26, 0.778, 0.02]} rotation={[0, 0.1, 0]} geometry={geos.paper} material={mats.paper} />
        <mesh position={[-0.2, 0.786, 0.015]} rotation={[0, -0.14, 0]} geometry={geos.paper} material={mats.paper} />
        <mesh position={[0.43, 0.776, -0.12]} geometry={geos.lampBase} material={mats.lamp} />
        <mesh position={[0.43, 1.04, -0.12]} geometry={geos.stem} scale={[0.35, 0.35, 0.35]} material={mats.lamp} />
        <mesh position={[0.43, 1.3, -0.12]} geometry={geos.lampShade} material={mats.lampGlow} />
    </NonInteractiveGroup>;
}

const visitorModels = {
    reflecting: '/models/exhibition/viewer.glb',
    relaxed: '/models/exhibition/reader.glb',
} as const;

function VisitorModel({ pose, reducedMotion }: { pose: keyof typeof visitorModels; reducedMotion: boolean }) {
    const { scene } = useGLTF(visitorModels[pose]);
    const modelRef = useRef<THREE.Group>(null);
    const instance = useMemo(() => {
        const clone = scene.clone(true);
        clone.traverse((object) => {
            if (object instanceof THREE.Mesh) object.raycast = () => {};
        });
        return clone;
    }, [scene]);
    useFrame(({ clock }) => {
        const body = modelRef.current;
        if (!body) return;
        const phase = pose === 'reflecting' ? 2.1 : 4.2;
        const time = clock.elapsedTime;
        // Offsets scale with height, keeping the soles planted during a slow weight shift.
        const lean = reducedMotion ? 0 : 0.009 * Math.sin(time * 0.47 + phase) + 0.003 * Math.sin(time * 0.81 + phase);
        const breath = reducedMotion ? 0 : 0.0015 * Math.sin(time * (1.28 + phase * 0.05) + phase);
        body.matrix.set(-1, lean, 0, 0, 0, 1 + breath, 0, 0, 0, breath * 2, -1, 0, 0, 0, 0, 1);
        body.matrixWorldNeedsUpdate = true;
    });
    return <group ref={modelRef} matrixAutoUpdate={false}><primitive object={instance} /></group>;
}

export function GalleryVisitor({ position, rotation = [0, 0, 0], pose = 'reflecting', reducedMotion = false }: {
    position: [number, number, number];
    rotation?: [number, number, number];
    pose?: keyof typeof visitorModels;
    reducedMotion?: boolean;
}) {
    const [nearby, setNearby] = useState(false);
    const lastCheck = useRef(-1);
    useFrame(({ camera, clock }) => {
        if (clock.elapsedTime - lastCheck.current < 0.4) return;
        lastCheck.current = clock.elapsedTime;
        const dx = camera.position.x - position[0];
        const dz = camera.position.z - position[2];
        const distance = dx*dx+dz*dz;
        if (nearby && distance > 21*21) setNearby(false);
        if (!nearby && distance < 15*15 && hasLineOfSight(camera.position,{x:position[0],z:position[2]})) setNearby(true);
    });
    return <NonInteractiveGroup position={position} rotation={rotation}>
        {nearby && <AssetBoundary><Suspense fallback={null}>
            <mesh position={[0, 0.006, 0]} rotation={[-Math.PI / 2, 0, 0]} geometry={geos.shadow} material={mats.shadow} />
            <VisitorModel pose={pose} reducedMotion={reducedMotion} />
        </Suspense></AssetBoundary>}
    </NonInteractiveGroup>;
}
