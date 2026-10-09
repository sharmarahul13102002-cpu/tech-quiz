import React from "react";

// Screen 1: full-page banner background with the welcome text.
// Needs BT1.webp inside frontend/public
export default function WelcomeHero({ children, showText = true, signInHint = false }) {
  return (
    <section
      className="relative flex min-h-[calc(100vh-4rem)] items-center justify-center overflow-hidden bg-cover bg-center px-4"
      style={{ backgroundColor: "#3b1a05", backgroundImage: "url(/BT1.webp)" }}
    >
      {/* dark overlay so the text is easy to read */}
      <div className="absolute inset-0 bg-black/60" />

      <div className="relative z-10 flex max-w-4xl flex-col items-center text-center">
        {showText && (
          <>
            <h1 className="text-4xl font-extrabold leading-tight text-white drop-shadow-lg sm:text-6xl lg:text-7xl">
              Welcome to SpeedMath
            </h1>
            <p className="mt-5 max-w-2xl text-base font-medium text-white/90 drop-shadow sm:text-xl">
              Challenge your mind. Test your speed. Master mathematics.
            </p>
          </>
        )}

        {/* shown only before sign-in */}
        {signInHint && (
          <div className="mt-8 inline-flex items-center gap-3 rounded-full border border-orange-300/60 bg-black/40 px-6 py-3 text-base font-semibold text-white shadow-lg backdrop-blur-sm sm:text-lg">
            <span className="relative flex h-3 w-3">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-orange-400 opacity-75" />
              <span className="relative inline-flex h-3 w-3 rounded-full bg-orange-500" />
            </span>
            Please Sign In to take the test
            <span aria-hidden className="text-orange-300">↗</span>
          </div>
        )}

        {/* the small loader bar is placed here after sign-in */}
        {children}
      </div>
    </section>
  );
}
