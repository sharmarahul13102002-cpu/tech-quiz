import React, { useEffect } from "react";
import { Lock } from "lucide-react";
import { Link } from "react-router-dom";

const Hero = () => {
  // Prevent page scrolling while this component is mounted
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  return (
    <>
      <div 
        className="h-screen w-screen overflow-hidden flex items-center justify-center relative"
        style={{
          backgroundImage: `linear-gradient(rgba(0, 0, 0, 0.65), rgba(0, 0, 0, 0.65)), url('/BT1.webp')`,
          backgroundSize: 'cover',
          backgroundPosition: 'center'
        }}
      >
        <div className="text-center px-6 relative z-10 max-w-2xl mx-auto text-white">
          {/* Logo container */}
          <div className="relative inline-flex mb-6">
            <div className="absolute inset-0 rounded-full bg-gradient-to-r from-orange-500 via-amber-500 to-yellow-500 animate-spin-slow blur-[3px]" />
            <div className="relative flex items-center justify-center w-24 h-24 rounded-full bg-white shadow-xl p-3">
              <img src="/bhanzu_logo.jpg" alt="Bhanzu Logo" className="w-full h-full object-contain rounded-full" />
            </div>
          </div>

          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight mb-3 text-white drop-shadow-md">
            Welcome to Speed Math Admin Panel
          </h1>

          {/* Animated login message */}
          <Link to='/dashboard' className="text-base text-orange-300 mt-6 font-bold inline-flex items-center justify-center gap-2 animate-pulse bg-black/40 px-5 py-2.5 rounded-full border border-orange-400/30 backdrop-blur-sm hover:bg-black/60 transition-colors">
            <Lock size={16} /> Please authenticate to continue
          </Link>
        </div>
      </div>
    </>
  );
};

export default Hero;