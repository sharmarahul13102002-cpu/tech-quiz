import React from "react";
import { UserButton, Show, SignInButton } from "@clerk/react";

// Top bar: logo + brand name (all white text) on the left,
// dark orange Sign In button (signed out) or the user avatar (signed in) on the right.
export const BRAND_ORANGE = "#EA580C"; // dark orange

export default function Navbar() {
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
        {/* Logo + brand name */}
        <div className="flex items-center gap-3">
          <img
            src="/bhanzu_logo.jpg"
            alt="Bhanzu logo"
            className="h-11 w-11 rounded-full object-cover"
          />
          <div className="leading-tight">
            <p className="text-lg font-bold text-white sm:text-xl">SpeedMath</p>
            <p className="text-xs text-white">Learning Platform</p>
          </div>
        </div>

        {/* Right side */}
        <div className="flex items-center">
          <Show when="signed-out">
            {/* pulsing ring behind the button keeps pointing the student to Sign In */}
            <span className="relative inline-flex">
              <span
                className="absolute inset-0 animate-ping rounded-lg opacity-60"
                style={{ backgroundColor: BRAND_ORANGE }}
              />
              <SignInButton mode="modal">
                <button
                  type="button"
                  className="signin-wave relative overflow-hidden rounded-lg px-6 py-2 text-sm font-bold text-white shadow-lg ring-2 ring-orange-200/80"
                  style={{ textShadow: "0 1px 2px rgba(0,0,0,0.45)" }}
                >
                  Sign In
                </button>
              </SignInButton>
            </span>
          </Show>
          <Show when="signed-in">
            <UserButton appearance={{ elements: { avatarBox: "w-9 h-9" } }} />
          </Show>
        </div>
      </div>
    </header>
  );
}
