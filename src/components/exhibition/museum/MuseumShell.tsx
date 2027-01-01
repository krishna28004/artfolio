"use client";

import { RoofLights } from "./Finishes";
import React from "react";
import { MUSEUM_CONFIG } from "../config/museum.config";
import { MuseumFloor } from "./MuseumFloor";
import { MuseumWall } from "./MuseumWall";
import { DoorwayPortal } from "./DoorwayPortal";
import { MuseumCeiling } from "./MuseumCeiling";

export function MuseumShell() {
  return (
    <group name="museum-shell">
      {/* 1. Continuous Multi-Room PBR Floors */}
      <MuseumFloor
        rooms={MUSEUM_CONFIG.rooms}
        doorways={MUSEUM_CONFIG.doorways}
      />

      {/* 2. Solid Deduplicated Architectural Walls & Dark Stone Skirting */}
      <MuseumWall />

      {/* 3. Classical Architrave & Grand Cased Doorway Portals */}
      <DoorwayPortal />

      {/* 4. Room Ceilings & Main Hall Recessed Coffer Skylight */}
      <MuseumCeiling /><RoofLights />

      {/* ========================================================= */}
      {/* 5. ARCHITECTURAL LIGHTING SYSTEM (Premium Museum Ambiance) */}
      {/* ========================================================= */}
      <group name="museum-lighting">
        {/* Soft Global Fill */}
        <hemisphereLight args={["#fffaf0", "#7c7770", 1.65]} />
        <ambientLight intensity={1.12} color="#fff8ee" />

        {/* Skylight Atrium Natural Downlight in Main Hall */}
        <directionalLight
          position={[0, 15, 6]}
          intensity={1.25}
          color="#fff8ed"
          castShadow={false}
        />

      </group>
    </group>
  );
}
