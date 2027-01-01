"use client";

import Link from "next/link";

export default function ArtistsError({ reset }: { reset: () => void }) {
  return <div className="mx-auto max-w-3xl px-6 py-24 text-text">
    <h1 role="alert" className="font-serif text-4xl">We couldn’t load the artist details.</h1>
    <p className="my-6 text-muted">Please try again in a moment.</p>
    <button onClick={reset} className="mr-8 min-h-11 border-b border-primary text-primary">Try again</button>
    <Link href="/artworks" className="text-sm underline underline-offset-4">Browse the collection</Link>
  </div>;
}
