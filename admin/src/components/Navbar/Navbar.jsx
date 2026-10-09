import React from "react";
import { Link, useLocation } from "react-router-dom";
import { Home, List } from "lucide-react";

import { UserButton, Show, SignInButton } from "@clerk/react";

// Admin top bar - same look as the student side:
// dark bar, all white text, wavy orange Sign In button (only when signed out).
export default function Navbar() {
  const location = useLocation();

  // Dashboard / List Quiz buttons: plain (not highlighted).
  // The page you are on only gets a soft light background.
  const navLinkClass = (path) =>
    `flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold text-white transition ${
      location.pathname === path
        ? "border-white/40 bg-white/15"
        : "border-white/20 bg-transparent hover:bg-white/10"
    }`;

  return (
    <header className="sticky top-0 z-50 w-full border-b border-white/10 bg-[#1a0f08] shadow-md">
      {/* moving wavy colour inside the Sign In button (left -> right) */}
      <style>{`
        @keyframes signInWave {
          0%   { background-position: 0% 50%; }
          100% { background-position: 200% 50%; }
        }
        .signin-wave {
          background-image: linear-gradient(
            100deg,
            #C2410C 0%, #EA580C 18%, #FB923C 36%, #FDBA74 50%,
            #FB923C 64%, #EA580C 82%, #C2410C 100%
          );
          background-size: 200% 100%;
          animation: signInWave 2s linear infinite;
        }
        .signin-wave:hover { animation-duration: 1s; }
      `}</style>

      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        {/* ================= LEFT SIDE: logo + name ================= */}
        <Link to="/dashboard" className="flex items-center gap-3 no-underline">
          <img
            src="/bhanzu_logo.jpg"
            alt="Bhanzu logo"
            className="h-11 w-11 rounded-full object-cover"
          />
          <div className="leading-tight">
            <p className="text-lg font-bold text-white sm:text-xl">
              SpeedMath Admin
            </p>
            <p className="text-xs text-white">Learning Platform</p>
          </div>
        </Link>

        {/* ================= CENTER: page links ================= */}
        <div className="flex items-center gap-3">
          <Link to="/dashboard" className={navLinkClass("/dashboard")}>
            <Home size={18} />
            <span>Dashboard</span>
          </Link>

          <Link to="/list" className={navLinkClass("/list")}>
            <List size={18} />
            <span>List Quiz</span>
          </Link>
        </div>

        {/* ================= RIGHT SIDE ================= */}
        <div className="flex min-w-[110px] items-center justify-end">
          {/* SIGNED OUT: only this button is highlighted */}
          <Show when="signed-out">
            <SignInButton mode="modal">
              <button
                type="button"
                className="signin-wave relative overflow-hidden rounded-lg px-6 py-2 text-sm font-bold text-white shadow-lg ring-2 ring-orange-200/80"
                style={{ textShadow: "0 1px 2px rgba(0,0,0,0.45)" }}
              >
                Sign In
              </button>
            </SignInButton>
          </Show>

          {/* SIGNED IN */}
          <Show when="signed-in">
            <UserButton
              appearance={{ elements: { avatarBox: "w-9 h-9" } }}
            />
          </Show>
        </div>
      </div>
    </header>
  );
}
