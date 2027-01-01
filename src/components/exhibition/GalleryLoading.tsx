import Link from "next/link";

export function LoadingRing() {
  return <span aria-hidden="true" className="mx-auto mb-5 block size-12 rounded-full border-2 border-primary/20 border-t-primary border-r-primary motion-safe:animate-spin" />;
}

export default function Loading() {
  return <div role="status" className="absolute inset-0 z-50 grid place-content-center bg-[#100f0e] text-center text-text">
    <LoadingRing />
    <p className="font-serif text-2xl">Opening the gallery</p>
    <Link className="mt-6 p-3 text-sm text-primary underline underline-offset-4" href="/exhibition/accessible">Browse in 2D</Link>
  </div>;
}
