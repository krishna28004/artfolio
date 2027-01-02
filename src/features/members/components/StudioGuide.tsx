"use client";
import { useState } from "react";
import { ArrowUpRight, MessageCircle, BookOpen } from "lucide-react";

const topics = [
  ["Track my sketch", "Open Your commissions above and choose your request number. You’ll find studio replies, the latest quote and delivery updates there. For an older guest order, use the private link from its email."],
  ["Apply as an artist", "Open Artist applications and send a portfolio link with your introduction. You can discuss it privately with the studio while the review is open. Approval unlocks Artist Studio."],
  ["Payment or refund", "Check the quote and payment status on the request before paying. If you were charged but the status has not changed, contact the studio with your request number. Never send a card number, password or verification code."],
  ["Change a request", "Open the request and message the studio before accepting the quote. For a delivered piece, use the revision or delivery issue options shown on your timeline."],
] as const;

export function StudioGuide() {
  const [topic, setTopic] = useState<number | null>(null);
  return <section aria-label="Help guide" className="mt-10 border-t border-primary/30 pt-7">
    <p className="flex items-center gap-2 text-xs uppercase tracking-[.18em] text-primary"><BookOpen size={16}/> Studio guide</p>
    <h2 className="my-3 font-serif text-3xl">How can we help?</h2>
    <p className="mb-5 text-sm text-muted">Choose a question for an instant answer, or leave a private message below.</p>
    <div className="grid gap-x-6 sm:grid-cols-2">
      {topics.map(([title], i) => <button type="button" key={title} aria-pressed={topic === i}
        onClick={() => setTopic(i)} className="flex min-h-12 items-center justify-between border-b border-white/15 py-3 text-left text-sm hover:text-primary aria-pressed:text-primary">{title}<ArrowUpRight size={16}/></button>)}
    </div>
    <div aria-live="polite">{topic !== null && <p className="mt-5 border-l-2 border-primary bg-primary/5 p-5 text-sm leading-6">{topics[topic][1]}</p>}</div>
    <button type="button" className="mt-4 flex items-center gap-2 py-3 text-sm text-primary" onClick={() => {
      const box = document.querySelector<HTMLDetailsElement>("#studio-support");
      if (box) { box.open = true; box.querySelector("textarea")?.focus(); }
    }}><MessageCircle size={17}/>Message the studio</button>
    <p className="mt-2 text-sm text-muted">Help &amp; contact · <a className="text-primary underline underline-offset-4 [overflow-wrap:anywhere]" href="mailto:krishnakumar2811004@gmail.com">krishnakumar2811004@gmail.com</a></p>
  </section>;
}
