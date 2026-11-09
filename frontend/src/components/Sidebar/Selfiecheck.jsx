import React, { useEffect, useRef, useState } from "react";

// Selfie step before the test (like the photo step of an online exam):
// the student puts the face inside a circle; when exactly one clear face is
// there for about 3 seconds the photo is taken by itself. The photo can be
// retaken. The picture is kept for the test (shown in the top-right corner
// and saved as evidence for the admin).
//
// Props
//  stream : the camera stream that is already running
//  detect : async (videoElement) => { faces: [{x, y, w, h, score}], vw, vh } or
//           null when the face detector is not available
//  onDone : ({ blob, url, faceFrac }) the student accepted the photo
//  onBack : the student goes back without a photo

const NEED_GOOD_CHECKS = 7; // 7 x 400 ms is about 3 seconds
const CHECK_EVERY_MS = 400;

const RING = {
  load: "#94a3b8",
  bad: "#f59e0b",
  stop: "#ef4444",
  good: "#16a34a",
};

export default function SelfieCheck({ stream, detect, onDone, onBack }) {
  const videoRef = useRef(null);
  const lumaCanvasRef = useRef(null);
  const goodRef = useRef(0);
  const busyRef = useRef(false);
  const failRef = useRef(0);
  const capturedRef = useRef(false);
  const [info, setInfo] = useState({ kind: "load", text: "Getting the camera check ready..." });
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [manual, setManual] = useState(false);
  const [shot, setShot] = useState(null);

  useEffect(() => {
    const v = videoRef.current;
    if (shot || !v || !stream) return undefined;
    v.srcObject = stream;
    v.muted = true;
    v.playsInline = true;
    v.setAttribute("playsinline", "true");
    v.play().catch(() => {});
    return () => {
      if (v.srcObject === stream) v.srcObject = null;
    };
  }, [stream, shot]);

  const brightness = () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return 255;
    if (!lumaCanvasRef.current) {
      lumaCanvasRef.current = document.createElement("canvas");
      lumaCanvasRef.current.width = 32;
      lumaCanvasRef.current.height = 24;
    }
    const c = lumaCanvasRef.current;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    if (!ctx) return 255;
    ctx.drawImage(v, 0, 0, c.width, c.height);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    return sum / (d.length / 4);
  };

  // Takes the photo: the middle square of the camera picture
  const capture = async (faceFrac) => {
    const v = videoRef.current;
    if (!v || !v.videoWidth || capturedRef.current) return;
    capturedRef.current = true;
    const side = Math.min(v.videoWidth, v.videoHeight);
    const canvas = document.createElement("canvas");
    canvas.width = 360;
    canvas.height = 360;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(
      v,
      (v.videoWidth - side) / 2,
      (v.videoHeight - side) / 2,
      side,
      side,
      0,
      0,
      360,
      360
    );
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (!blob) {
      capturedRef.current = false;
      return;
    }
    setShot({ blob, url: URL.createObjectURL(blob), faceFrac: faceFrac || 0 });
  };

  useEffect(() => {
    if (shot) return undefined;
    capturedRef.current = false;
    goodRef.current = 0;
    failRef.current = 0;
    setSecondsLeft(0);
    const id = setInterval(async () => {
      if (busyRef.current || capturedRef.current) return;
      const v = videoRef.current;
      if (!v || !v.videoWidth) return;
      busyRef.current = true;
      try {
        const res = await detect(v);
        if (!res) {
          failRef.current += 1;
          if (failRef.current >= 15) {
            setManual(true);
            setInfo({
              kind: "bad",
              text: "The automatic check is not available. Place your face inside the circle and press Take photo.",
            });
          }
          return;
        }
        const faces = (res.faces || []).filter((f) => f.score >= 0.5 && f.w >= res.vw * 0.06);
        let msg = null;
        let kind = "bad";
        let faceFrac = 0;
        if (faces.length === 0) {
          msg = "Your face is not visible. Please move into the circle.";
        } else if (faces.length > 1) {
          msg = "Only you should be in the picture. Please ask others to move away.";
          kind = "stop";
        } else {
          const f = faces[0];
          faceFrac = f.w / res.vw;
          const cx = (f.x + f.w / 2) / res.vw;
          const cy = (f.y + f.h / 2) / res.vh;
          if (faceFrac < 0.16) msg = "Please come a little closer.";
          else if (faceFrac > 0.6) msg = "Please move back a little.";
          else if (Math.abs(cx - 0.5) > 0.18 || Math.abs(cy - 0.5) > 0.22)
            msg = "Please move to the center of the circle.";
          else if (brightness() < 50) msg = "It is too dark. Please add light in front of you.";
        }
        if (msg) {
          goodRef.current = 0;
          setSecondsLeft(0);
          setInfo({ kind, text: msg });
          return;
        }
        goodRef.current += 1;
        const left = Math.max(0, Math.ceil(((NEED_GOOD_CHECKS - goodRef.current) * CHECK_EVERY_MS) / 1000));
        setSecondsLeft(left);
        setInfo({ kind: "good", text: left > 0 ? "Looks good. Hold still..." : "Taking the photo..." });
        if (goodRef.current >= NEED_GOOD_CHECKS) await capture(faceFrac);
      } catch (error) {
        console.error("SELFIE CHECK ERROR:", error);
      } finally {
        busyRef.current = false;
      }
    }, CHECK_EVERY_MS);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shot]);

  const retake = () => {
    if (shot?.url) URL.revokeObjectURL(shot.url);
    setShot(null);
    setInfo({ kind: "load", text: "Getting the camera check ready..." });
  };

  const ring = RING[shot ? "good" : info.kind] || RING.load;
  const size = 280;

  return (
    <div className="fixed inset-0 z-[10010] flex items-center justify-center bg-slate-900/80 p-4">
      <div className="w-[420px] max-w-full rounded-2xl bg-white p-6 text-center shadow-2xl">
        <h2 className="text-xl font-extrabold text-slate-900">
          {shot ? "Is this photo clear?" : "Place your face inside the circle"}
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          This photo is shown during your test and saved as your registered photo.
        </p>

        <div
          className="relative mx-auto mt-5 overflow-hidden rounded-full bg-slate-200"
          style={{
            width: size,
            height: size,
            border: `6px solid ${ring}`,
            boxShadow: `0 0 0 8px ${ring}22`,
            transition: "border-color 150ms",
          }}
        >
          {shot ? (
            <img src={shot.url} alt="Your photo" className="h-full w-full object-cover" />
          ) : (
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              className="h-full w-full object-cover"
              style={{ transform: "scaleX(-1)" }}
            />
          )}
          {!shot && secondsLeft > 0 && (
            <div className="absolute inset-0 flex items-center justify-center text-6xl font-extrabold text-white drop-shadow-lg">
              {secondsLeft}
            </div>
          )}
        </div>

        {!shot && (
          <p
            className="mt-4 min-h-[44px] text-sm font-semibold"
            style={{ color: info.kind === "good" ? "#15803d" : info.kind === "stop" ? "#b91c1c" : "#475569" }}
          >
            {info.text}
          </p>
        )}

        <div className="mt-4 flex flex-col items-center gap-2">
          {shot ? (
            <>
              <button
                type="button"
                onClick={() => onDone({ blob: shot.blob, url: shot.url, faceFrac: shot.faceFrac })}
                className="w-56 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-bold text-white hover:bg-emerald-700"
              >
                Use this photo
              </button>
              <button
                type="button"
                onClick={retake}
                className="w-56 rounded-xl bg-slate-200 px-5 py-3 text-sm font-bold text-slate-700 hover:bg-slate-300"
              >
                Retake
              </button>
            </>
          ) : (
            manual && (
              <button
                type="button"
                onClick={() => capture(0)}
                className="w-56 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-bold text-white hover:bg-emerald-700"
              >
                Take photo
              </button>
            )
          )}
          <button
            type="button"
            onClick={onBack}
            className="mt-1 text-xs font-semibold text-slate-500 underline"
          >
            Go back
          </button>
        </div>
      </div>
    </div>
  );
}
