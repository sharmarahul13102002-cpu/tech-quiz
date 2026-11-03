import React, { useEffect, useState } from "react";

// Personal test links look like  https://<quiz site>/?t=<code>
// - No ?t= in the address: the quiz opens as it always did.
// - A ?t= link: the server says if it is still valid (24 hours after it was e-mailed).
//   Valid -> the quiz opens. Late -> the "link expired" page below.
// After a valid check this browser tab remembers it, so a refresh or the sign-in redirect never shows "expired" mid-test.

const API = `${import.meta.env.VITE_API_URL || "http://localhost:8080"}/api`;
const KEY = "inviteOkToken";
const ORANGE = "#e5672b";
const BLUE = "#24479C";

const readToken = () => {
  try {
    return new URLSearchParams(window.location.search).get("t") || "";
  } catch {
    return "";
  }
};
const remembered = () => {
  try {
    return sessionStorage.getItem(KEY) || "";
  } catch {
    return "";
  }
};
const remember = (t, test = "") => {
  try {
    sessionStorage.setItem(KEY, t);
    // the test this link was sent for (the quiz opens that test); empty = the normal test
    sessionStorage.setItem("inviteTest", test || "");
  } catch {
    /* ignore */
  }
};

const fmt = (d) =>
  new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true })
    .format(new Date(d))
    .replace(/\bam\b/i, "AM")
    .replace(/\bpm\b/i, "PM") + " IST";

const page = { minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, background: "#faf6f3", fontFamily: "inherit" };
const card = { maxWidth: 520, width: "100%", background: "#fff", border: "1px solid #eadfd8", borderRadius: 20, padding: "34px 26px", textAlign: "center", boxShadow: "0 10px 30px rgba(0,0,0,.06)" };

function Shell({ title, children }) {
  return (
    <div style={page}>
      <div style={card}>
        <div style={{ width: 64, height: 64, borderRadius: "50%", background: "#fbe4e2", display: "grid", placeItems: "center", margin: "0 auto 14px" }} aria-hidden="true">
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#b3261e" strokeWidth="2" strokeLinecap="round">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 2" />
          </svg>
        </div>
        <h1 style={{ fontSize: 24, margin: "0 0 10px", color: "#2a2320" }}>{title}</h1>
        {children}
      </div>
    </div>
  );
}

const Times = ({ rows }) => (
  <div style={{ textAlign: "left", background: "#f3eeea", borderRadius: 12, padding: "14px 16px", margin: "16px 0", display: "grid", gap: 8, fontSize: 14 }}>
    {rows.map(([k, v]) => (
      <div key={k} style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <span style={{ color: "#7a6f69" }}>{k}</span>
        <b style={{ color: "#2a2320" }}>{v}</b>
      </div>
    ))}
  </div>
);

export default function InviteGate({ children }) {
  const [token] = useState(readToken);
  // checking | ok | expired | replaced | unknown | error
  const [state, setState] = useState(() => (token && remembered() !== token ? "checking" : "ok"));
  const [info, setInfo] = useState(null);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    if (!token || (remembered() === token && tries === 0)) return;
    let stop = false;
    setState("checking");
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 60000); // the server may be waking up
    fetch(`${API}/test-invites/check/${encodeURIComponent(token)}`, { signal: ctrl.signal })
      .then((r) => r.json())
      .then((d) => {
        if (stop) return;
        setInfo(d);
        if (d.state === "valid") {
          remember(token, d.classGroup || "");
          setState("ok");
        } else setState(d.state || "error");
      })
      .catch(() => !stop && setState("error"))
      .finally(() => clearTimeout(timer));
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [token, tries]);

  if (state === "ok") return children;

  if (state === "checking")
    return (
      <div style={page}>
        <div style={{ textAlign: "center", color: BLUE }}>
          <div style={{ width: 34, height: 34, border: "4px solid #dde3ef", borderTopColor: ORANGE, borderRadius: "50%", margin: "0 auto 12px", animation: "invspin 0.9s linear infinite" }} />
          <style>{"@keyframes invspin{to{transform:rotate(360deg)}}"}</style>
          Checking your test link…
        </div>
      </div>
    );

  if (state === "expired")
    return (
      <Shell title="This test link has expired">
        <p style={{ margin: 0, color: "#2a2320" }}>You opened this link after its time was over, so the test cannot be started.</p>
        <Times rows={[["Test sent", fmt(info.sentAt)], ["Link expired", fmt(info.expiresAt)], ["You opened it", fmt(info.now)]]} />
        <p style={{ margin: 0, color: "#7a6f69", fontSize: 14 }}>Please write to the Speed Math Team and ask for a new test link.</p>
      </Shell>
    );

  if (state === "replaced")
    return (
      <Shell title="A newer test link was sent to you">
        <p style={{ margin: 0, color: "#2a2320" }}>This link has been replaced. Please open the latest e-mail from the Speed Math Team and use the link in it.</p>
      </Shell>
    );

  if (state === "disabled")
    return (
      <Shell title="This test link is closed">
        <p style={{ margin: "0 0 12px", color: "#2a2320" }}>This link is no longer active, so the test cannot be started.</p>
        <p style={{ margin: 0, color: "#7a6f69", fontSize: 14 }}>Please write to the Speed Math Team and ask for a new test link.</p>
      </Shell>
    );

  if (state === "unknown")
    return (
      <Shell title="This test link is not correct">
        <p style={{ margin: 0, color: "#2a2320" }}>Please copy the full link from your e-mail, or write to the Speed Math Team for a new one.</p>
      </Shell>
    );

  return (
    <Shell title="We could not check your link">
      <p style={{ margin: "0 0 16px", color: "#2a2320" }}>Please check your internet and try again.</p>
      <button type="button" onClick={() => setTries((n) => n + 1)} style={{ background: ORANGE, color: "#fff", border: 0, borderRadius: 12, padding: "12px 22px", fontWeight: 700, cursor: "pointer", fontSize: 15 }}>
        Try again
      </button>
    </Shell>
  );
}
