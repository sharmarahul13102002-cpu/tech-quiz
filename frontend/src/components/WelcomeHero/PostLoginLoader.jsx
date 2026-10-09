import React, { useEffect, useState } from "react";

// Small loading bar shown under the welcome text, ONLY after the student signs in.
// Runs for 2 seconds, then calls onDone() to open the next screen.
const LOADER_COLOR = "#22C55E"; // green fill
const LOADER_MS = 2000; // 2 seconds

export default function PostLoginLoader({ onDone, durationMs = LOADER_MS }) {
  const [percent, setPercent] = useState(0);

  useEffect(() => {
    const start = Date.now();
    const timer = setInterval(() => {
      const p = Math.min(100, Math.round(((Date.now() - start) / durationMs) * 100));
      setPercent(p);
      if (p >= 100) {
        clearInterval(timer);
        onDone && onDone();
      }
    }, 40);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="mt-6 flex flex-col items-center">
      <div className="h-3.5 w-56 overflow-hidden rounded-full border-2 border-white bg-white/90">
        <div
          className="h-full rounded-full"
          style={{
            width: `${percent}%`,
            backgroundColor: LOADER_COLOR,
            transition: "width 40ms linear",
          }}
        />
      </div>
      <p className="mt-2 text-sm font-semibold text-white">{percent}%</p>
    </div>
  );
}
