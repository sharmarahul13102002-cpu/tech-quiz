import React, { useEffect } from "react";
import { Link } from "react-router-dom";
import { useAuth, SignInButton } from "@clerk/react";

const Hero = () => {
  const { isSignedIn, isLoaded } = useAuth();

  // Prevent page scrolling while this component is mounted
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  const pillClass =
    "mt-8 inline-flex items-center gap-3 rounded-full border border-orange-300/60 bg-black/40 px-6 py-3 text-base font-semibold text-white shadow-lg backdrop-blur-sm transition-colors hover:bg-black/60 sm:text-lg";

  return (
    <>
      <div
        className="relative flex h-[calc(100vh-4rem)] w-full items-center justify-center overflow-hidden"
        style={{
          backgroundImage: `linear-gradient(rgba(0, 0, 0, 0.65), rgba(0, 0, 0, 0.65)), url('/BT1.webp')`,
          backgroundSize: "cover",
          backgroundPosition: "center",
        }}
      >
        <div className="relative z-10 mx-auto max-w-2xl px-6 text-center text-white">
          {/* Logo container */}
          <div className="relative mb-6 inline-flex">
            <div className="absolute inset-0 rounded-full bg-gradient-to-r from-orange-500 via-amber-500 to-yellow-500 animate-spin-slow blur-[3px]" />
            <div className="relative flex h-24 w-24 items-center justify-center rounded-full bg-white p-3 shadow-xl">
              <img
                src="/bhanzu_logo.jpg"
                alt="Bhanzu Logo"
                className="h-full w-full rounded-full object-contain"
              />
            </div>
          </div>

          <h1 className="mb-3 text-4xl font-extrabold tracking-tight text-white drop-shadow-md sm:text-5xl">
            Welcome to Speed Math Admin Panel
          </h1>

          {/* Before sign-in: sign-in message (same style as the student side) */}
          {isLoaded && !isSignedIn && (
            <SignInButton mode="modal">
              <button type="button" className={pillClass}>
                <span className="relative flex h-3 w-3">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-orange-400 opacity-75" />
                  <span className="relative inline-flex h-3 w-3 rounded-full bg-orange-500" />
                </span>
                Please Sign In to continue
                <span aria-hidden className="text-orange-300">↗</span>
              </button>
            </SignInButton>
          )}

          {/* After sign-in: go to the dashboard */}
          {isLoaded && isSignedIn && (
            <Link to="/dashboard" className={pillClass}>
              Go to Dashboard
              <span aria-hidden className="text-orange-300">→</span>
            </Link>
          )}
        </div>
      </div>
    </>
  );
};

export default Hero;
