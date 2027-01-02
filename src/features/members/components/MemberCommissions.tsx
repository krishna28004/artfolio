"use client";
import { useEffect, useState } from "react";
import Link from "next/link";

type Item = { id: string; request_reference: string; status: string };
export function MemberCommissions({ orders }: { orders?: boolean }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/member/commissions", { signal: controller.signal, cache: "no-store" })
      .then(async r => { if (!r.ok) throw Error(); return r.json(); })
      .then(data => setItems(data.commissions))
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, []);
  return <section className="space-y-3 border-t border-white/15 pt-6">
    <h2 className="font-serif text-2xl">Your commissions</h2>
    {error ? <p role="alert">Requests are temporarily unavailable.</p> : !items ? <p>Loading requests…</p> :
      items.length ? items.map(item => <Link key={item.id} href={`/commission/track/${item.id}`}
        className="block border border-white/15 p-4 text-primary">{item.request_reference} · {item.status.replaceAll("_", " ")} →</Link>) :
      <p className="text-muted">You have no account-linked requests yet.</p>}
    {orders && <Link href="/commission" className="inline-block py-2 text-primary underline underline-offset-4">Request a commission</Link>}
  </section>;
}
