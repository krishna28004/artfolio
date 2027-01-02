import { useId } from "react";

export const avatarOptions = [
  { id: "palette", label: "Coral currents", colors: ["#e97659", "#187c82", "#f5c476"] },
  { id: "pencil", label: "Lilac bloom", colors: ["#9677bc", "#dca5cc", "#f4ca9c"] },
  { id: "sun", label: "Amber horizon", colors: ["#d85e38", "#f6ad49", "#75423e"] },
  { id: "flower", label: "Sage garden", colors: ["#548c76", "#b7c896", "#e9cf9a"] },
  { id: "frame", label: "Indigo waves", colors: ["#254b80", "#66a5be", "#e4d3af"] },
] as const;
export type AvatarId = typeof avatarOptions[number]["id"];

export function ArtAvatar({ sticker = "palette", className = "" }: { sticker?: string; className?: string }) {
  const id = useId().replace(/:/g, "");
  const [a,b,c] = (avatarOptions.find(option => option.id === sticker) || avatarOptions[0]).colors;
  return <svg aria-hidden="true" viewBox="0 0 100 100" className={`shrink-0 rounded-full ${className}`}>
    <defs><clipPath id={id}><circle cx="50" cy="50" r="50" /></clipPath></defs>
    <g clipPath={`url(#${id})`}>
      <path fill={a} d="M0 0h100v100H0z" />
      <path fill={b} d="M-15 69C9 8 36 75 58 26S98 5 117-9v48C75 28 85 74 48 74S17 100-8 106z" />
      <path fill={c} d="M-9 91C18 40 41 92 65 48S101 28 114 22v15C83 40 86 76 55 79S17 72-9 106z" />
      <path fill={a} opacity=".7" d="M-6 70C20 25 36 76 60 34S99 14 110 9v5C76 22 74 53 54 58S16 41-6 78z" />
      <path fill="none" stroke={c} strokeWidth="1.3" opacity=".65" d="M-5 84C18 36 38 86 64 43S98 24 110 17M-4 94C20 51 43 91 67 53S100 33 110 29" />
    </g>
  </svg>;
}
