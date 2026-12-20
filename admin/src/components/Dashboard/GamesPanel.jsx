import React, { useEffect, useMemo, useState } from "react";
import { Download, RefreshCw, Search } from "lucide-react";
import * as XLSX from "xlsx";
import { useApi } from "../../services/api/api.js";

/* =========================================================
   SPEED MATH GAMES (admin only)
   Two tabs:
   - Not enrolled: visitors who gave name and email (5 free plays per game)
   - Enrolled: students signed in with their enrollment number
     (unlimited plays, shown by enrollment number)
   ========================================================= */

// Names of the games. If a new game is added on the games website,
// it still shows here with its id until you add its name below.
const GAME_NAMES = {
  "flash-anzan": "Flash Anzan",
  "memory-cascade": "Memory Cascade",
  hangman: "Number Hangman",
  hectoc: "Hectoc",
  kenken: "KenKen",
  nullify: "Nullify",
  sudoku: "Sudoku",
  queens: "Queens",
};

const gameName = (id) => GAME_NAMES[id] || id;

const fmtDate = (d) => {
  const x = new Date(d);
  return Number.isNaN(x.getTime())
    ? ""
    : x.toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

const StatCard = ({ label, value, hint }) => (
  <div className="rounded-xl border border-gray-200 bg-gray-50 p-4">
    <p className="text-xs font-medium uppercase tracking-wide text-gray-500">{label}</p>
    <p className="mt-1 text-2xl font-bold text-gray-800">{value}</p>
    {hint ? <p className="mt-0.5 text-xs text-gray-400">{hint}</p> : null}
  </div>
);

const PAGE = 50;

const TabButton = ({ active, onClick, children }) => (
  <button
    type="button"
    onClick={onClick}
    className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
      active ? "bg-orange-500 text-white shadow" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
    }`}
  >
    {children}
  </button>
);

/* =========================================================
   WEEKLY LEADERBOARD (admin view)
   Shows the board the students see, and every score behind it.
   "Remove" hides an entry (or all entries of one person this week).
   "Restore" brings it back. Nothing is ever deleted.
   ========================================================= */
const LB_GROUPS = ["1-2", "3-4", "5-7"];
const SELECT_CLASS = "rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 outline-none focus:border-indigo-500";

const LeaderboardAdmin = ({ request }) => {
  const [week, setWeek] = useState("current");
  const [weeks, setWeeks] = useState([]); // every week that has scores - old weeks are kept for ever
  const board = "enrolled"; // the leaderboard is only for enrolled students
  const [group, setGroup] = useState("1-2");
  const [scores, setScores] = useState(null);
  const [standing, setStanding] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  const load = async () => {
    try {
      setLoading(true);
      setError("");
      const q = `week=${week}&board=${board}&group=${group}`;
      const [a, b] = await Promise.all([request(`/games/admin/scores?${q}`), request(`/games/admin/leaderboard?${q}&limit=10`)]);
      setScores(a);
      setStanding(b);
    } catch (e) {
      setError(e?.message || "Could not load the leaderboard");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    request("/games/admin/weeks")
      .then((r) => setWeeks(Array.isArray(r?.weeks) ? r.weeks : []))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [week, group]);

  const act = async (key, url, body) => {
    try {
      setBusy(key);
      setError("");
      await request(url, "POST", body);
      await load();
    } catch (e) {
      setError(e?.message || "Something went wrong");
    } finally {
      setBusy("");
    }
  };

  const rows = scores?.rows || [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <select value={week} onChange={(e) => setWeek(e.target.value)} className={SELECT_CLASS}>
          {weeks.length === 0 ? (
            <option value="current">This week</option>
          ) : (
            weeks.map((w) => (
              <option key={w.key} value={w.current ? "current" : w.key}>
                {w.label}
              </option>
            ))
          )}
        </select>
        <span className="rounded-lg bg-orange-50 px-3 py-2 text-sm font-semibold text-orange-700">Enrolled students board</span>
        <select value={group} onChange={(e) => setGroup(e.target.value)} className={SELECT_CLASS}>
          {LB_GROUPS.map((g) => (
            <option key={g} value={g}>
              Class {g}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
        >
          <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
          Refresh
        </button>
        {scores?.weekKey ? <span className="text-sm text-gray-500">Week {scores.weekKey} (Monday to Sunday)</span> : null}
      </div>

      {error ? <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600">{error}</p> : null}

      <div>
        <h3 className="mb-2 text-sm font-semibold text-gray-700">What students see (top 10)</h3>
        {!standing || standing.top.length === 0 ? (
          <p className="text-sm text-gray-500">No scores on this board yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-gray-200">
            <table className="min-w-full text-sm">
              <thead className="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-4 py-2">Rank</th>
                  <th className="px-4 py-2">Name</th>
                  <th className="px-4 py-2">Games</th>
                  <th className="px-4 py-2 text-right">Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {standing.top.map((r) => (
                  <tr key={`${r.rank}-${r.name}`}>
                    <td className="px-4 py-2 font-bold text-gray-800">#{r.rank}</td>
                    <td className="px-4 py-2 text-gray-800">{r.name}</td>
                    <td className="px-4 py-2 text-gray-600">{r.games}</td>
                    <td className="px-4 py-2 text-right font-semibold text-gray-800">{r.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div>
        <h3 className="mb-2 text-sm font-semibold text-gray-700">Every score in this week ({rows.length}, newest first)</h3>
        {rows.length === 0 ? (
          <p className="text-sm text-gray-500">{loading ? "Loading…" : "No scores yet."}</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-gray-200">
            <table className="min-w-full text-sm">
              <thead className="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-4 py-3">Shown as</th>
                  <th className="px-4 py-3">Real name</th>
                  <th className="px-4 py-3">Email / enrollment no.</th>
                  <th className="px-4 py-3">Game</th>
                  <th className="px-4 py-3">Result</th>
                  <th className="px-4 py-3 text-right">Points</th>
                  <th className="px-4 py-3">Badges</th>
                  <th className="px-4 py-3">When</th>
                  <th className="px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {rows.map((r) => (
                  <tr key={r.id} className={`align-top ${r.hidden ? "bg-gray-50 text-gray-400 line-through" : ""}`}>
                    <td className="px-4 py-3 font-medium">{r.shownAs}</td>
                    <td className="px-4 py-3">{r.name || "—"}</td>
                    <td className="px-4 py-3">{r.enrollmentNo || r.email || "—"}</td>
                    <td className="px-4 py-3">{gameName(r.gameId)}</td>
                    <td className="px-4 py-3">{r.detail}</td>
                    <td className="px-4 py-3 text-right font-semibold">
                      {r.points}
                      <span className="font-normal text-gray-400"> / {r.maxPoints}</span>
                    </td>
                    <td className="px-4 py-3">
                      {(r.badges || []).length ? (r.badges || []).map((b) => (<span key={b.title} title={b.title} className="mr-1 inline-block whitespace-nowrap rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 no-underline">{b.icon} {b.title}</span>)) : "—"}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">{fmtDate(r.createdAt)}</td>
                    <td className="px-4 py-3 whitespace-nowrap no-underline">
                      <div className="flex flex-col items-start gap-1">
                        <button
                          type="button"
                          disabled={busy === r.id}
                          onClick={() => act(r.id, `/games/admin/score/${r.id}/hide`, { hidden: !r.hidden })}
                          className={`text-xs font-semibold hover:underline disabled:opacity-50 ${r.hidden ? "text-green-700" : "text-red-600"}`}
                        >
                          {r.hidden ? "Restore this entry" : "Remove this entry"}
                        </button>
                        {!r.hidden ? (
                          <button
                            type="button"
                            disabled={busy === `p${r.leadId}`}
                            onClick={() => act(`p${r.leadId}`, "/games/admin/player/hide", { leadId: r.leadId, weekKey: scores.weekKey, hidden: true })}
                            className="text-xs font-semibold text-red-600 hover:underline disabled:opacity-50"
                          >
                            Remove this person (this week)
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-2 text-xs text-gray-400">
          Removing only hides the entry from the leaderboard and badges. It can always be restored. Check this list now and then.
        </p>
      </div>
    </div>
  );
};

const GamesPanel = () => {
  const { request } = useApi();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [onlyLimit, setOnlyLimit] = useState(false);
  const [visible, setVisible] = useState(PAGE);
  const [tab, setTab] = useState("visitors"); // "visitors" = not enrolled, "enrolled", "leaderboard"

  const load = async () => {
    try {
      setLoading(true);
      setError("");
      setData(await request("/games/admin/leads"));
    } catch (e) {
      setError(e?.message || "Could not load the games data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const freePlays = data?.freePlays || 5;
  // Old server (without the enrolled part) -> only the "Not enrolled" tab works
  const isEnr = tab === "enrolled" && !!data?.enrolled;
  const view = isEnr ? data.enrolled : data;
  const t = view?.totals;
  const perGame = view?.perGame || [];
  const visitorCount = data?.totals?.people ?? 0;
  const enrolledCount = data?.enrolled?.leads?.length ?? 0;
  const maxGamePlays = Math.max(...perGame.map((g) => g.plays), 1);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (view?.leads || []).filter((l) => {
      if (!isEnr && onlyLimit && !l.hitLimit) return false;
      if (!q) return true;
      return [l.enrollmentNo, l.name, l.email, l.parentEmail, l.mobile].some((v) => String(v || "").toLowerCase().includes(q));
    });
  }, [view, search, onlyLimit, isEnr]);

  useEffect(() => setVisible(PAGE), [search, onlyLimit, tab]);

  const downloadExcel = () => {
    if (!data) return;
    const wb = XLSX.utils.book_new();
    const gameIds = [...new Set([...Object.keys(GAME_NAMES), ...perGame.map((g) => g.gameId)])];

    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        (isEnr ? data.leads : filtered).map((l) => {
          const row = {
            Name: l.name,
            Email: l.email,
            Mobile: l.mobile || "",
            "Signed up": fmtDate(l.createdAt),
            "Last seen": fmtDate(l.lastSeenAt),
          };
          gameIds.forEach((id) => {
            row[gameName(id)] = l.plays?.[id] || 0;
          });
          row["Total plays"] = l.totalPlays;
          row[`Reached ${freePlays} plays in a game`] = l.hitLimit ? "Yes" : "No";
          row["Tries after the limit"] = l.blockedTries;
          return row;
        })
      ),
      "Not enrolled"
    );

    if (data.enrolled) {
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(
          (isEnr ? filtered : data.enrolled.leads).map((l) => {
            const row = {
              "Enrollment number": l.enrollmentNo,
              Student: l.name,
              Grade: l.grade || "",
              "Parent email": l.parentEmail || "",
              "Last played": fmtDate(l.lastPlayedAt),
            };
            gameIds.forEach((id) => {
              row[gameName(id)] = l.plays?.[id] || 0;
            });
            row["Total plays"] = l.totalPlays;
            return row;
          })
        ),
        "Enrolled"
      );
    }

    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        (data.perGame || []).map((g) => ({
          Game: gameName(g.gameId),
          "People who played": g.players,
          "Total plays": g.plays,
          [`People who reached ${freePlays} plays`]: g.hitLimit,
          "Tries after the limit": g.blocked,
        }))
      ),
      "Games (not enrolled)"
    );

    XLSX.writeFile(wb, "speed_math_games.xlsx");
  };

  return (
    <div className="mt-6 bg-white rounded-2xl shadow-xl overflow-hidden">
      <div className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-gray-100">
        <div>
          <h2 className="text-xl font-bold text-gray-800">Speed Math Games</h2>
          <p className="text-sm text-gray-500 mt-1">
            Who plays on the games website. Visitors get {freePlays} free plays per game; enrolled students play without a limit.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
            Refresh
          </button>
          <button
            type="button"
            onClick={downloadExcel}
            disabled={!data}
            className="inline-flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50"
          >
            <Download size={16} />
            Download Excel
          </button>
        </div>
      </div>

      <div className="p-5 space-y-6">
        {error ? <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600">{error}</p> : null}

        {!data && loading ? <p className="text-sm text-gray-500">Loading…</p> : null}

        {data ? (
          <>
            <div className="flex flex-wrap gap-2">
              <TabButton active={tab === "visitors"} onClick={() => setTab("visitors")}>
                Not enrolled ({visitorCount})
              </TabButton>
              <TabButton active={tab === "enrolled"} onClick={() => setTab("enrolled")}>
                Enrolled ({enrolledCount})
              </TabButton>
              <TabButton active={tab === "leaderboard"} onClick={() => setTab("leaderboard")}>
                Weekly leaderboard
              </TabButton>
            </div>

            {tab === "leaderboard" ? (
              <LeaderboardAdmin request={request} />
            ) : (
              <>

            {tab === "enrolled" && !data.enrolled ? (
              <p className="rounded-lg bg-yellow-50 px-4 py-3 text-sm text-yellow-700">
                The server has not been updated for enrolled students yet.
              </p>
            ) : null}

            {isEnr ? (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <StatCard label="Enrolled who played" value={t.people} hint="Signed in with enrollment number" />
                <StatCard label="Total plays" value={t.totalPlays} hint="All games together" />
                <StatCard label="Average per student" value={t.avgPerStudent} hint="Plays per student who played" />
                <StatCard label="Enrolled, never played" value={t.neverPlayed} hint="Has an enrollment number, no plays" />
              </div>
            ) : (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <StatCard label="People signed in" value={t.people} hint="Name and email given" />
                <StatCard label="Total plays" value={t.totalPlays} hint="All games together" />
                <StatCard label={`Reached ${freePlays} plays`} value={t.reachedLimit} hint="Used all free plays of a game" />
                <StatCard label="Signed in, never played" value={t.neverPlayed} hint="Filled the form only" />
              </div>
            )}

            <div>
              <h3 className="mb-3 text-sm font-semibold text-gray-700">Plays per game</h3>
              {perGame.length === 0 ? (
                <p className="text-sm text-gray-500">No plays yet.</p>
              ) : (
                <div className="space-y-2">
                  {perGame.map((g) => (
                    <div key={g.gameId} className="flex items-center gap-3 text-sm">
                      <span className="w-40 shrink-0 text-gray-600">{gameName(g.gameId)}</span>
                      <div className="h-3 flex-1 overflow-hidden rounded-full bg-gray-100">
                        <div
                          className="h-full rounded-full bg-orange-500"
                          style={{ width: `${Math.round((g.plays / maxGamePlays) * 100)}%` }}
                        />
                      </div>
                      <span className="w-48 text-right text-gray-700">
                        <b>{g.plays}</b> plays · {g.players} {g.players === 1 ? "person" : "people"}
                        {g.hitLimit ? ` · ${g.hitLimit} reached limit` : ""}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <h3 className="text-sm font-semibold text-gray-700">
                  {isEnr ? "Enrolled students" : "People"} ({filtered.length}
                  {!isEnr && t.people > t.shown ? ` of ${t.people}, newest ${t.shown} shown` : ""})
                </h3>
                <div className="flex flex-wrap items-center gap-3">
                  {!isEnr ? (
                    <label className="inline-flex items-center gap-2 text-sm text-gray-600">
                      <input type="checkbox" checked={onlyLimit} onChange={(e) => setOnlyLimit(e.target.checked)} />
                      Only people who reached {freePlays} plays
                    </label>
                  ) : null}
                  <div className="relative">
                    <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder={isEnr ? "Search enrollment number or name" : "Search name or email"}
                      className="w-64 rounded-lg border border-gray-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
              </div>

              {filtered.length === 0 ? (
                <p className="text-sm text-gray-500">{(view.leads || []).length === 0 ? (isEnr ? "No enrolled student has opened the games yet." : "Nobody has signed in yet.") : "No one matches."}</p>
              ) : (
                isEnr ? (
                <div className="overflow-x-auto rounded-xl border border-gray-200">
                  <table className="min-w-full text-sm">
                    <thead className="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                      <tr>
                        <th className="px-4 py-3">Enrollment no.</th>
                        <th className="px-4 py-3">Student</th>
                        <th className="px-4 py-3">Grade</th>
                        <th className="px-4 py-3">Parent email</th>
                        <th className="px-4 py-3">Plays per game</th>
                        <th className="px-4 py-3 text-right">Total</th>
                        <th className="px-4 py-3">Last played</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {filtered.slice(0, visible).map((l) => (
                        <tr key={l.id} className="align-top">
                          <td className="px-4 py-3 whitespace-nowrap font-mono text-xs font-semibold text-gray-800">{l.enrollmentNo}</td>
                          <td className="px-4 py-3 font-medium text-gray-800">{l.name}</td>
                          <td className="px-4 py-3 text-gray-600">{l.grade || "—"}</td>
                          <td className="px-4 py-3 text-gray-600">{l.parentEmail || "—"}</td>
                          <td className="px-4 py-3">
                            {Object.keys(l.plays || {}).length === 0 ? (
                              <span className="text-gray-400">—</span>
                            ) : (
                              <div className="flex flex-wrap gap-1.5">
                                {Object.entries(l.plays).map(([id, n]) => (
                                  <span key={id} className="rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-700">
                                    {gameName(id)} {n}
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-gray-800">{l.totalPlays}</td>
                          <td className="px-4 py-3 whitespace-nowrap text-gray-500">{l.lastPlayedAt ? fmtDate(l.lastPlayedAt) : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-gray-200">
                  <table className="min-w-full text-sm">
                    <thead className="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                      <tr>
                        <th className="px-4 py-3">Name</th>
                        <th className="px-4 py-3">Email</th>
                        <th className="px-4 py-3">Mobile (older sign-ins)</th>
                        <th className="px-4 py-3">Signed up</th>
                        <th className="px-4 py-3">Plays per game</th>
                        <th className="px-4 py-3 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {filtered.slice(0, visible).map((l) => (
                        <tr key={l.id} className="align-top">
                          <td className="px-4 py-3 font-medium text-gray-800">{l.name}</td>
                          <td className="px-4 py-3 text-gray-600">{l.email}</td>
                          <td className="px-4 py-3 text-gray-600">{l.mobile || "—"}</td>
                          <td className="px-4 py-3 whitespace-nowrap text-gray-500">{fmtDate(l.createdAt)}</td>
                          <td className="px-4 py-3">
                            {Object.keys(l.plays || {}).length === 0 ? (
                              <span className="text-gray-400">—</span>
                            ) : (
                              <div className="flex flex-wrap gap-1.5">
                                {Object.entries(l.plays).map(([id, n]) => (
                                  <span
                                    key={id}
                                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                                      n >= freePlays ? "bg-orange-100 text-orange-700" : "bg-gray-100 text-gray-700"
                                    }`}
                                  >
                                    {gameName(id)} {n}/{freePlays}
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-gray-800">{l.totalPlays}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                )
              )}

              {filtered.length > visible ? (
                <button
                  type="button"
                  onClick={() => setVisible((v) => v + PAGE)}
                  className="mt-3 text-sm font-semibold text-indigo-600 hover:underline"
                >
                  Show more ({filtered.length - visible} more)
                </button>
              ) : null}
            </div>
              </>
            )}
          </>
        ) : null}
      </div>
    </div>
  );
};

export default GamesPanel;