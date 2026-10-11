import React from "react";
import { Users, HelpCircle, Clock, CheckCircle, ArrowRight } from "lucide-react";

// Screen 3: instructions page. Same orange look as Screen 2.
// The "Ready to Start" bar at the bottom is always visible (sticky).
const ORANGE = "#EA580C";
const ORANGE_DARK = "#C2410C";

function StatTile({ icon: Icon, label, value }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-orange-100 bg-orange-50/60 px-4 py-2">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-orange-100">
        <Icon size={20} style={{ color: ORANGE_DARK }} />
      </div>
      <div>
        <p className="text-lg font-bold leading-tight text-gray-900">{value}</p>
        <p className="text-xs text-gray-500">{label}</p>
      </div>
    </div>
  );
}

export default function InstructionsScreen({
  groupName,
  questionCount,
  timeMinutes,
  instructionGroups, // [{ title, items: [string], danger?: boolean }]
  previousAnswered, // number
  consent,
  setConsent,
  consentError,
  cameraError,
  isStarting,
  onStart,
  onChangeGroup,
}) {
  return (
    <div
      className="relative flex min-h-[calc(100vh-4rem)] flex-col"
      style={{ backgroundColor: "#FFF6EE", fontFamily: "Segoe UI, Arial, Helvetica, sans-serif" }}
    >
      {/* scrolling content */}
      <div className="flex-1 px-4 py-4">
        <div className="mx-auto w-full max-w-5xl rounded-2xl border border-orange-100 bg-white p-5 shadow-lg sm:px-8 sm:py-6">
          {/* heading */}
          <div className="text-center">
            <h1 className="text-2xl font-bold sm:text-3xl" style={{ color: ORANGE_DARK }}>
              Ready to Start?
            </h1>
            <p className="text-sm text-gray-600">Please read the instructions carefully</p>
            <div className="mx-auto mt-2 h-0.5 w-14" style={{ backgroundColor: ORANGE }} />
          </div>

          {/* test details */}
          <div className={`mt-4 grid gap-3 ${timeMinutes ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
            <StatTile icon={Users} label="Class Group" value={groupName} />
            <StatTile icon={HelpCircle} label="Questions" value={questionCount} />
            {timeMinutes ? (
              <StatTile icon={Clock} label="Time Limit" value={`${timeMinutes} min`} />
            ) : null}
          </div>

          {/* instructions */}
          <div className="mt-5 md:columns-2 md:gap-10">
            {instructionGroups.map((group) => (
              <section key={group.title} className="mb-4 break-inside-avoid">
                <h2
                  className="mb-2 border-l-4 pl-3 text-base font-bold"
                  style={{
                    borderColor: group.danger ? "#DC2626" : ORANGE,
                    color: group.danger ? "#B91C1C" : ORANGE_DARK,
                  }}
                >
                  {group.title}
                </h2>
                <ul className="space-y-1.5">
                  {group.items.map((text, idx) => (
                    <li key={idx} className="flex items-start gap-3 text-sm leading-5 text-gray-700">
                      <CheckCircle
                        size={18}
                        className="mt-0.5 shrink-0"
                        style={{ color: group.danger ? "#DC2626" : ORANGE }}
                      />
                      <span>{text}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>

          {previousAnswered > 0 && (
            <p className="mt-3 rounded-lg border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-800">
              You have previously answered {previousAnswered} questions. Starting fresh will reset
              your progress.
            </p>
          )}

          <div className="mt-2 text-center">
            <button
              type="button"
              onClick={onChangeGroup}
              className="text-sm font-medium text-gray-500 underline hover:text-orange-700"
            >
              Change class group
            </button>
          </div>
        </div>
      </div>

      {/* bottom bar: always visible */}
      <div className="sticky bottom-0 z-30 border-t border-orange-200 bg-white/95 shadow-[0_-4px_16px_rgba(154,52,18,0.08)] backdrop-blur">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <label className="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="mt-1 h-4 w-4 shrink-0"
                style={{ accentColor: ORANGE }}
              />
              <span className="text-sm leading-5 text-gray-700">
                I agree to camera monitoring. Photos may be taken during the test for review.
              </span>
            </label>
            {consentError && <p className="mt-1 text-xs text-red-600">{consentError}</p>}
            {cameraError && <p className="mt-1 text-xs text-red-600">{cameraError}</p>}
          </div>

          <button
            type="button"
            onClick={onStart}
            disabled={isStarting}
            className="flex shrink-0 items-center justify-center gap-2 rounded-lg px-8 py-3 text-base font-semibold text-white shadow-md transition disabled:cursor-not-allowed disabled:opacity-60"
            style={{ backgroundColor: ORANGE }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = ORANGE_DARK)}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = ORANGE)}
          >
            {isStarting ? "Starting..." : "Ready to Start"}
            {!isStarting && <ArrowRight size={18} />}
          </button>
        </div>
      </div>
    </div>
  );
}
