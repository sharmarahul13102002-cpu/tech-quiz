import { Menu, X } from "lucide-react";
import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import {
  backgroundDesigns,
  svgPatterns,
  navbarAnimations,
  navbarStyles,
} from "../../assets/dummyStyles";

import {
  UserButton,
  Show,
  SignInButton,
} from "@clerk/react";

export default function Navbar({
  logoSrc,
  quizType = "default",
  onLogoClick = () => {},
}) {
  const navigate = useNavigate();

  const [menuOpen, setMenuOpen] = useState(false);
  const [isHovering, setIsHovering] = useState(false);

  const navRef = useRef(null);
  const menuBtnRef = useRef(null);
  const menuRef = useRef(null);

  const design =
    backgroundDesigns[quizType] ||
    backgroundDesigns.default;

  const pattern =
    svgPatterns[design.pattern] ||
    svgPatterns.abstract;

  // Close mobile menu when clicking outside
  useEffect(() => {
    if (!menuOpen) return;

    const handleDocClick = (e) => {
      if (
        navRef.current?.contains(e.target) ||
        menuBtnRef.current?.contains(e.target) ||
        menuRef.current?.contains(e.target)
      ) {
        return;
      }

      setMenuOpen(false);
    };

    document.addEventListener("click", handleDocClick, {
      capture: true,
    });

    return () => {
      document.removeEventListener("click", handleDocClick, {
        capture: true,
      });
    };
  }, [menuOpen]);

  const goTo = (path) => {
    navigate(path);
    setMenuOpen(false);
  };

  return (
    <div className={navbarStyles.container}>

      <nav
        ref={navRef}
        className={navbarStyles.nav(
          design.borderColor,
          isHovering
        )}
        onMouseEnter={() => setIsHovering(true)}
        onMouseLeave={() => setIsHovering(false)}
      >

        {/* ================= BACKGROUND PATTERN ================= */}
        <div className={navbarStyles.patternContainer}>
          <div
            className={navbarStyles.patternLayer}
            style={{
              backgroundImage: pattern,
              ...navbarStyles.backgroundPatternStyle,
            }}
          />
        </div>

        <div className={navbarStyles.innerContainer}>

          <div className={navbarStyles.flexContainer}>

            {/* ================= LEFT SIDE ================= */}
            <div className="flex items-center min-w-[150px]">
              <div className="flex items-center gap-2">
                <span className="text-xl font-bold text-blue-600">
                  ⚡
                </span>

                <span className="text-sm font-bold text-gray-600 tracking-wide">
                  TEST PORTAL
                </span>
              </div>
            </div>

            {/* ================= CENTER TITLE ================= */}
            <div className={navbarStyles.titleContainer}>
              <div className={navbarStyles.titleWrapper}>
                <div className={navbarStyles.titleBox}>

                  <h1
                    className={navbarStyles.titleText(
                      design.textColor
                    )}
                  >
                    <span
                      className={navbarStyles.titleGradient}
                    >
                      SPEED MATH TEST SCREEN
                    </span>
                  </h1>

                </div>
              </div>
            </div>

            {/* ================= RIGHT SIDE ================= */}
            <div className="flex items-center justify-end gap-3 min-w-[150px]">

              {/* Secure Test Badge */}
              <div className="hidden sm:flex items-center gap-2 px-3 py-2 rounded-lg bg-green-50 border border-green-200">
                <span className="text-sm">
                  🔒
                </span>

                <span className="text-xs font-semibold text-green-700">
                  SECURE TEST
                </span>
              </div>

              {/* Login - Logged Out */}
              <Show when="signed-out">
                <SignInButton mode="modal">
                  <button
                    className={navbarStyles.buttonBase(
                      design.accentColor
                    )}
                  >
                    Login
                  </button>
                </SignInButton>
              </Show>

              {/* User - Logged In */}
              <Show when="signed-in">
                <div className="flex items-center justify-center">
                  <UserButton
                    appearance={{
                      elements: {
                        avatarBox: "w-9 h-9",
                      },
                    }}
                  />
                </div>
              </Show>

            </div>

            {/* ================= MOBILE MENU BUTTON ================= */}
            <button
              ref={menuBtnRef}
              onClick={() =>
                setMenuOpen((s) => !s)
              }
              className={`lg:hidden ${navbarStyles.mobileMenuButton(
                design.accentColor
              )}`}
            >
              {menuOpen ? <X /> : <Menu />}
            </button>

          </div>

          {/* ================= MOBILE MENU ================= */}
          {menuOpen && (
            <div
              ref={menuRef}
              className={navbarStyles.mobileMenuWrapper}
            >

              {/* Secure Test */}
              <div className="flex items-center gap-2 px-4 py-2 rounded-lg bg-green-50 border border-green-200">
                <span>🔒</span>

                <span className="text-sm font-semibold text-green-700">
                  SECURE TEST
                </span>
              </div>

              {/* Login - Logged Out */}
              <Show when="signed-out">
                <SignInButton mode="modal">
                  <button
                    className={navbarStyles.buttonBase(
                      design.accentColor
                    )}
                  >
                    Login
                  </button>
                </SignInButton>
              </Show>

              {/* User - Logged In */}
              <Show when="signed-in">
                <UserButton />
              </Show>

            </div>
          )}

        </div>

      </nav>

      {/* Navbar animations */}
      <style>{navbarAnimations}</style>

    </div>
  );
}