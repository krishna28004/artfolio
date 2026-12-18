import { useEffect, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import type { PlayerPose } from "./Controls";
import { MUSEUM_CONFIG } from "./config/museum.config";

export function Footsteps({ pose, paused }: { pose: RefObject<PlayerPose | null>; paused: boolean }) {
  const audio = useRef<AudioContext | null>(null);
  const samples = useRef(new Map<boolean, AudioBuffer>());
  const previous = useRef({ beat: 0, air: false });
  useEffect(() => {
    const buffers = samples.current;
    const controller = new AbortController();
    const files = ["left", "right"].map(async side => {
      try {
        const response = await fetch(`/audio/exhibition/${side}.mp3`, { signal: controller.signal });
        return response.ok ? await response.arrayBuffer() : null;
      } catch { return null; }
    });
    function unlock() {
      if (!window.AudioContext || document.hidden) return;
      try {
        const ctx = audio.current ?? new AudioContext();
        if (!audio.current) {
          audio.current = ctx;
          files.forEach(async (file, index) => {
            const bytes = await file;
            if (!bytes || controller.signal.aborted) return;
            try {
              const buffer = await ctx.decodeAudioData(bytes);
              if (!controller.signal.aborted) buffers.set(index === 1, buffer);
            } catch { /* Keep the other shoe available if decoding fails. */ }
          });
        }
        if (ctx.state !== "running") void ctx.resume().catch(() => {});
      } catch { /* Playback is optional on restricted browsers. */ }
    }
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      controller.abort();
      buffers.clear();
      void audio.current?.close().catch(() => {});
      audio.current = null;
    };
  }, []);
  useFrame(() => {
    const player = pose.current;
    if (!player) return;
    const beat = Math.floor((player.phase ?? 0) / Math.PI + .5);
    const landing = previous.current.air && !player.airborne;
    const contact = beat !== previous.current.beat || landing;
    previous.current.beat = beat;
    previous.current.air = !!player.airborne;
    const ctx = audio.current;
    if (!contact || player.airborne || paused || document.hidden || ctx?.state !== "running") return;
    const { x, z } = player.position;
    const floor = MUSEUM_CONFIG.rooms.find(({ bounds: b }) =>
      x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ)?.floorType;
    const stone = !player.floor && (floor === "limestone-tile" || floor === "polished-marble");
    const right = beat % 2 === 1;
    const buffer = samples.current.get(right) ?? samples.current.get(!right);
    if (!buffer) return;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = (landing ? .81 : .98 + .012 * (player.pace ?? 0)) + Math.random() * .04;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = stone ? 11500 : 6400;
    const gain = ctx.createGain();
    gain.gain.value = landing ? .88 : .29 + .058 * (player.pace ?? 0);
    source.connect(filter).connect(gain).connect(ctx.destination);
    source.start();
  });
  return null;
}
