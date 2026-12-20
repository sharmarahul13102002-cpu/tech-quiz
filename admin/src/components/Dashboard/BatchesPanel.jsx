import React, { useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { latestPerStudent, markQuestions, levelOf, GROUP_ORDER } from "./ReportCard.jsx";

/* =========================================================
   BATCHES
   Every class (1-2, 3-4, 5-7) and every batch (Explorers, Builders, Climbers,
   Tier A, Tier A+) is shown separately.
   The batch of a student is worked out exactly like in the Report Cards tab
   (score %, see levelOf in ReportCard.jsx). The latest result of each student
   is used.
   ========================================================= */

const CLASSES = ["1-2", "3-4", "5-7"];
const BATCH_COLOR = {
  Explorers: "#8e5bd1",
  Builders: "#3a7bd5",
  Climbers: "#2e9e6b",
  "Tier A": "#e0a21b",
  "Tier A+": "#e5672b",
};

// "Grade 3-4", "Class 3-4", "3 - 4" ... -> "3-4"  (only the 3 real class groups)
const classOf = (grade) => {
  const m = String(grade || "").match(/(\d+)\s*(?:-|–|—|to)\s*(\d+)/i);
  const key = m ? `${m[1]}-${m[2]}` : "";
  return CLASSES.includes(key) ? key : "";
};

const fmtDate = (d) => {
  const x = new Date(d);
  return isNaN(x.getTime()) ? "-" : x.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
};

export default function BatchesPanel({ results = [], quizzes = [] }) {
  const [selected, setSelected] = useState(null); // { cls, batch }
  const [copied, setCopied] = useState("");

  // { "3-4": { Climbers: [rows], ... }, ... }
  const data = useMemo(() => {
    const out = {};
    CLASSES.forEach((c) => {
      out[c] = {};
      GROUP_ORDER.forEach((g) => (out[c][g] = []));
    });
    latestPerStudent(Array.isArray(results) ? results : []).forEach((r) => {
      const cls = classOf(r.grade);
      if (!cls) return;
      const g = String(r.grade || "").trim().toLowerCase();
      const qz = (Array.isArray(quizzes) ? quizzes : []).find((q) => String(q.grade || "").trim().toLowerCase() === g);
      const hasKey = !!qz && Array.isArray(qz.questions) && qz.questions.some((q) => q.answerKey || q.answerText);
      if (!hasKey) return;
      const lv = levelOf(markQuestions(r, qz), qz);
      if (!lv || !out[cls][lv.group]) return;
      out[cls][lv.group].push({
        name: String(r.studentName || "-").trim(),
        email: String(r.email || "").trim(),
        phone: String(r.phone || "").trim(),
        cls,
        course: lv.course,
        batch: lv.group,
        ok: lv.ok,
        total: lv.total,
        pct: lv.pct,
        at: r.createdAt || r.startDate || "",
      });
    });
    CLASSES.forEach((c) =>
      GROUP_ORDER.forEach((g) => out[c][g].sort((a, b) => b.pct - a.pct || a.name.localeCompare(b.name)))
    );
    return out;
  }, [results, quizzes]);

  const sheetRows = (rows) =>
    rows.map((r, i) => ({
      "#": i + 1,
      "Student": r.name,
      "Class": r.cls,
      "Course": r.course,
      "Batch": r.batch,
      "Correct": r.ok,
      "Total questions": r.total,
      "Score %": r.pct,
      "Email": r.email || "-",
      "Mobile": r.phone || "-",
      "Test date": fmtDate(r.at),
    }));

  const widths = [{ wch: 5 }, { wch: 24 }, { wch: 8 }, { wch: 18 }, { wch: 12 }, { wch: 9 }, { wch: 15 }, { wch: 9 }, { wch: 32 }, { wch: 16 }, { wch: 14 }];

  const downloadBatch = (cls, batch) => {
    const rows = data[cls][batch];
    const ws = XLSX.utils.json_to_sheet(sheetRows(rows));
    ws["!cols"] = widths;
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `${cls} ${batch}`.slice(0, 31));
    XLSX.writeFile(wb, `Batch_${cls}_${batch.replace("+", "plus").replace(/\s+/g, "_")}.xlsx`);
  };

  const downloadAll = () => {
    const wb = XLSX.utils.book_new();
    let any = false;
    CLASSES.forEach((cls) =>
      GROUP_ORDER.forEach((batch) => {
        const rows = data[cls][batch];
        if (!rows.length) return;
        any = true;
        const ws = XLSX.utils.json_to_sheet(sheetRows(rows));
        ws["!cols"] = widths;
        XLSX.utils.book_append_sheet(wb, ws, `${cls} ${batch}`.slice(0, 31));
      })
    );
    if (!any) return;
    XLSX.writeFile(wb, `SPEED_MATH_BATCHES_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const copyEmails = async (cls, batch) => {
    const emails = Array.from(new Set(data[cls][batch].map((r) => r.email).filter(Boolean)));
    const text = emails.join(", ");
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
      } catch {
        /* ignore */
      }
      document.body.removeChild(ta);
    }
    setCopied(`${cls}|${batch}`);
    setTimeout(() => setCopied(""), 2500);
  };

  const total = CLASSES.reduce((n, c) => n + GROUP_ORDER.reduce((m, g) => m + data[c][g].length, 0), 0);

  return (
    <div className="mt-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#1f2547]">Batches</h2>
          <p className="text-sm text-gray-500">
            Made from each student's latest score ({total} students). Same groups as in the Report Cards tab.
          </p>
        </div>
        <button
          type="button"
          onClick={downloadAll}
          disabled={total === 0}
          className="rounded-xl bg-[#1f2547] px-4 py-2 text-sm font-bold text-white shadow disabled:cursor-not-allowed disabled:opacity-40"
        >
          Download all batches (Excel)
        </button>
      </div>

      {total === 0 && (
        <div className="rounded-2xl bg-white p-6 text-center text-gray-500 shadow-xl">
          No student has taken a Class 1-2, 3-4 or 5-7 test yet. Batches will show up here when results come in.
        </div>
      )}

      {CLASSES.map((cls) => {
        const count = GROUP_ORDER.reduce((m, g) => m + data[cls][g].length, 0);
        const open = selected && selected.cls === cls ? selected.batch : null;
        return (
          <div key={cls} className="mb-6">
            <h3 className="mb-2 text-base font-bold text-[#1f2547]">
              Class {cls} <span className="text-sm font-medium text-gray-500">· {count} students</span>
            </h3>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
              {GROUP_ORDER.map((b) => {
                const isOpen = open === b;
                const col = BATCH_COLOR[b];
                return (
                  <button
                    type="button"
                    key={b}
                    onClick={() => setSelected(isOpen ? null : { cls, batch: b })}
                    className="rounded-2xl bg-white p-3 text-left shadow-md transition hover:shadow-lg"
                    style={{ border: `2px solid ${isOpen ? col : "#e6e8f0"}` }}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold" style={{ color: col }}>
                      <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: col }} />
                      {b === "Explorers" || b === "Builders" || b === "Climbers" ? "Foundational" : "Basic Speed Math"}
                    </div>
                    <div className="text-base font-bold text-[#1f2547]">{b}</div>
                    <div className="mt-1 text-2xl font-bold text-[#1f2547]">{data[cls][b].length}</div>
                    <div className="text-xs text-gray-500">students</div>
                  </button>
                );
              })}
            </div>

            {open && (
              <div className="mt-3 rounded-2xl bg-white p-4 shadow-xl" style={{ border: `2px solid ${BATCH_COLOR[open]}` }}>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-bold text-[#1f2547]">
                    Class {cls} · {open} batch ({data[cls][open].length})
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => downloadBatch(cls, open)}
                      disabled={data[cls][open].length === 0}
                      className="rounded-lg bg-[#e5672b] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40"
                    >
                      Download this batch (Excel)
                    </button>
                    <button
                      type="button"
                      onClick={() => copyEmails(cls, open)}
                      disabled={data[cls][open].length === 0}
                      className="rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-bold text-[#1f2547] disabled:opacity-40"
                    >
                      {copied === `${cls}|${open}` ? "Copied ✓" : "Copy parent emails"}
                    </button>
                  </div>
                </div>
                {data[cls][open].length === 0 ? (
                  <p className="py-3 text-sm text-gray-500">No student in this batch yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="text-xs uppercase text-gray-500">
                          <th className="p-2">#</th>
                          <th className="p-2">Student</th>
                          <th className="p-2">Score</th>
                          <th className="p-2">Parent email</th>
                          <th className="p-2">Mobile</th>
                          <th className="p-2">Test date</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data[cls][open].map((r, i) => (
                          <tr key={`${r.name}-${i}`} className="border-t border-gray-100">
                            <td className="p-2">{i + 1}</td>
                            <td className="p-2 font-bold">{r.name}</td>
                            <td className="p-2">{r.ok}/{r.total} · {r.pct}%</td>
                            <td className="p-2">{r.email || "-"}</td>
                            <td className="p-2">{r.phone || "-"}</td>
                            <td className="p-2">{fmtDate(r.at)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}