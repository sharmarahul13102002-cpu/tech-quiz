import { useAuth } from "@clerk/react";
import { Routes, Route, Navigate } from "react-router-dom";
import { Show } from "@clerk/react";
import Home from "./pages/Home/Home";
import MyResult from "./pages/MyResult/MyResult";

// True on a phone or a tablet (iPad too, also when it asks for the "desktop site").
// A laptop with a touch screen is NOT blocked: its main input is still a mouse / touchpad.
const isPhoneOrTablet = () => {
  try {
    const ua = navigator.userAgent || "";
    if (/Android|iPhone|iPad|iPod|Mobile|Tablet|Silk|Kindle|PlayBook|BlackBerry|Opera Mini/i.test(ua)) return true;
    // iPad in "desktop site" mode says it is a Mac, but a Mac has no touch screen
    if (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) return true;
    // Main input is a finger (no mouse hover)
    if (window.matchMedia && window.matchMedia("(hover: none) and (pointer: coarse)").matches) return true;
  } catch {
    /* if anything fails, do not block */
  }
  return false;
};

function LaptopOnly() {
  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "24px",
        background: "#f4f4f7",
        fontFamily: "system-ui, -apple-system, 'Segoe UI', Arial, sans-serif",
      }}
    >
      <div
        style={{
          maxWidth: 420,
          width: "100%",
          background: "#fff",
          borderRadius: 24,
          padding: "36px 28px",
          textAlign: "center",
          boxShadow: "0 12px 40px rgba(0,0,0,.12)",
        }}
      >
        <div style={{ fontSize: 56, lineHeight: 1 }}>{"\u{1F4BB}"}</div>
        <h1 style={{ margin: "14px 0 10px", fontSize: 24, color: "#1f130d" }}>
          Please use a laptop or desktop
        </h1>
        <p style={{ margin: 0, color: "#555", fontSize: 16, lineHeight: 1.6 }}>
          This test can only be taken on a laptop or desktop computer.
          It cannot be taken on a mobile phone or a tablet.
        </p>
        <p style={{ margin: "18px 0 0", color: "#888", fontSize: 14 }}>
          Open this page on a laptop or desktop to begin.
        </p>
      </div>
    </div>
  );
}

export default function App() {
  const { isLoaded } = useAuth();
  if (!isLoaded) return null;

  const blocked = isPhoneOrTablet();

  return (
    <Routes>
      <Route path="/" element={blocked ? <LaptopOnly /> : <Home />} />
      <Route
        path="/result"
        element={
          <>
            <Show when="signed-in">
              <MyResult />
            </Show>

            <Show when="signed-out">
              <Navigate to="/" />
            </Show>
          </>
        }
      />
    </Routes>
  );
}