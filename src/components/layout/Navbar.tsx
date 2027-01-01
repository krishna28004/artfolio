"use client";
import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { Container } from "./Container";
import { Sidebar } from "./Sidebar";
import { Heart, UserRound } from "lucide-react";
import { useFavorites } from "@/features/favorites/hooks/use-favorites";
import { ArtAvatar } from "@/features/members/components/ArtAvatar";
import { createClient } from "@/utils/supabase/client";
import { MemberProfile } from "@/features/members/components/MemberProfile";

export function Navbar({ membersOpen, profilesOpen }: { membersOpen: boolean; profilesOpen: boolean }) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileMounted, setProfileMounted] = useState(false);
  const profileArea = useRef<HTMLDivElement>(null);
  const profileButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!profileOpen) return;
    const outside = (e: PointerEvent) => {
      if (!profileArea.current?.contains(e.target as Node)) setProfileOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setProfileOpen(false); profileButton.current?.focus(); }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, [profileOpen]);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const { favorites } = useFavorites();
  const [avatar, setAvatar] = useState<string | null>(null);
  useEffect(() => {
    if (!membersOpen) return;
    let live = true;
    let generation = 0;
    const refresh = async () => {
      const current = ++generation;
      try {
        const response = await fetch("/api/member/profile", { cache: "no-store" });
        const data = response.ok ? await response.json() : null;
        if (live && current === generation) setAvatar(data?.profile?.sticker || null);
      } catch { if (live && current === generation) setAvatar(null); }
    };
    void refresh();
    window.addEventListener("artfolio:profile-updated", refresh);
    const subscription = createClient().auth.onAuthStateChange(() => { setTimeout(() => { if (live) void refresh(); }, 0); });
    return () => {
      live = false;
      window.removeEventListener("artfolio:profile-updated", refresh);
      subscription.data.subscription.unsubscribe();
    };
  }, [membersOpen]);

  // Prevent background scrolling and restore the trigger when the menu closes.
  useEffect(() => {
    if (!isSidebarOpen) return;
    const previousOverflow = document.body.style.overflow;
    const trigger = menuButtonRef.current;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsSidebarOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
      trigger?.focus();
    };
  }, [isSidebarOpen]);

  return (
    <>
      <header className="fixed top-0 z-40 w-full glass-panel">
        <Container>
          <div className="flex h-20 items-center justify-between">
            <Link href="/" className="group flex flex-col items-start gap-0.5">
              <span className="text-[28px] sm:text-[32px] font-serif tracking-[0.2em] font-light bg-clip-text text-transparent bg-gradient-to-r from-[#d9b870] via-[#ffebb8] to-[#bd9544] transition-all duration-700 group-hover:brightness-125">
                ARTFOLIO
              </span>
              <span className="block w-full h-[1px] bg-gradient-to-r from-[#d9b870]/80 via-[#ffebb8]/40 to-transparent scale-x-0 group-hover:scale-x-100 origin-left transition-transform duration-700"></span>
            </Link>

            <div className="flex items-center gap-2 sm:gap-5">
              {/* Saved Collection Link (Desktop) */}
              <Link
                href="/saved"
                className="hidden md:flex items-center gap-2 text-muted/60 hover:text-primary transition-all duration-500 relative group"
              >
                <Heart className={`w-4 h-4 transition-colors duration-500 ${favorites.length > 0 ? 'fill-primary text-primary' : ''}`} />
                <span className="font-sans text-[11px] uppercase tracking-[0.2em]">Saved</span>
                {favorites.length > 0 && (
                  <span className="absolute -top-1.5 -right-2 w-3.5 h-3.5 bg-primary text-black text-[8px] font-bold rounded-full flex items-center justify-center animate-in zoom-in duration-300">
                    {favorites.length}
                  </span>
                )}
              </Link>

              {membersOpen ? <div ref={profileArea} className="relative">
              <button ref={profileButton} type="button" aria-label="Sign in or open your profile" aria-expanded={profileOpen} aria-controls="account-panel" title="Sign in / Profile"
                onClick={() => { setProfileMounted(true); setProfileOpen(!profileOpen); setIsSidebarOpen(false); }}
                className="grid h-11 w-11 shrink-0 place-items-center rounded-[50%] border border-[#c6a46d]/60 text-[#e2bf84] transition-colors hover:border-primary hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
                {avatar ? <ArtAvatar sticker={avatar} className="size-9" /> : <UserRound size={21} strokeWidth={1.5} aria-hidden />}
              </button>
              {profileMounted && <div hidden={!profileOpen} id="account-panel" role="region" aria-label="Account"
                className="account-popover fixed right-3 top-20 z-50 max-h-[calc(100dvh-92px)] w-[min(420px,calc(100vw-24px))] overflow-y-auto rounded-xl border border-[#554932] bg-[#121211] p-3 shadow-2xl sm:right-8">
                <div className="flex justify-end"><button type="button" aria-label="Close account panel" onClick={() => {setProfileOpen(false); profileButton.current?.focus();}} className="px-3 py-1 text-muted hover:text-primary">✕</button></div>
                <MemberProfile embedded enabled following={profilesOpen} applications={profilesOpen} commission={false} />
              </div>}
              </div> : <Link href="/profile" aria-label="Sign in or open your profile" className="grid size-11 place-items-center rounded-full border border-[#c6a46d]/60 text-primary"><UserRound size={21}/></Link>}
              {/* Hamburger Button */}
              <button
                ref={menuButtonRef}
                onClick={() => setIsSidebarOpen(true)}
                className="flex flex-col justify-center items-center w-11 h-11 gap-1.5 group z-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                aria-label="Open Menu"
                aria-expanded={isSidebarOpen}
                aria-controls="site-menu-panel"
              >
                <div className="w-8 h-[1px] bg-text group-hover:bg-primary transition-colors duration-[600ms]"></div>
                <div className="w-8 h-[1px] bg-text group-hover:bg-primary transition-colors duration-[600ms]"></div>
                <div className="w-8 h-[1px] bg-text group-hover:bg-primary transition-colors duration-[600ms]"></div>
              </button>
            </div>
          </div>
        </Container>
      </header>

      <Sidebar isOpen={isSidebarOpen} onClose={() => setIsSidebarOpen(false)} membersOpen={membersOpen} profilesOpen={profilesOpen} />
    </>
  );
}
