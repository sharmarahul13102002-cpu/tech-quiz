import React from "react";
import {
  User,
  Mail,
  Phone,
  Users,
  ArrowRight,
  BookOpen,
} from "lucide-react";

// Screen 2: details form (name, email, mobile, class group).
// All the data and rules live in Sidebar.jsx - this file is only the look.
const ORANGE = "#EA580C";
const ORANGE_DARK = "#C2410C";

const inputBase =
  "w-full rounded-lg border bg-white px-4 py-2 text-[15px] text-gray-800 placeholder-gray-400 outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-200";

function Field({ icon: Icon, label, error, children }) {
  return (
    <div className="mt-3">
      <label className="mb-1 flex items-center gap-2 text-sm font-semibold text-gray-800">
        <Icon size={16} className="text-gray-700" />
        {label}
      </label>
      {children}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

export default function DetailsScreen({
  entryForm,
  setEntryForm,
  entryErrors,
  setEntryErrors,
  groupOptions, // [{ id, name, questions, time }]
  onSubmit,
}) {
  const setValue = (key, value) => {
    setEntryForm({ ...entryForm, [key]: value });
    setEntryErrors({ ...entryErrors, [key]: "" });
  };

  const border = (key) => (entryErrors[key] ? "border-red-400" : "border-gray-300");

  return (
    <div
      className="relative flex min-h-[calc(100vh-4rem)] overflow-hidden"
      style={{ backgroundColor: "#FFF6EE", fontFamily: "Segoe UI, Arial, Helvetica, sans-serif" }}
    >
      {/* LEFT PANEL (hidden on small screens) */}
      <aside
        className="relative hidden w-[380px] shrink-0 border-r border-orange-100 px-10 py-14 lg:block"
        style={{ backgroundColor: "#FFEEDF" }}
      >
        <h2 className="text-4xl font-bold text-gray-800">
          Speed<span style={{ color: ORANGE }}>Math</span>
        </h2>
        <p className="mt-2 text-base text-gray-600">
          Think Fast <span className="mx-1">•</span> Calculate Faster
        </p>
        <div className="mt-5 h-0.5 w-14" style={{ backgroundColor: ORANGE }} />

        <div className="mt-10 flex gap-4 rounded-xl border border-orange-100 bg-white/60 p-5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-orange-100">
            <BookOpen size={24} style={{ color: ORANGE_DARK }} />
          </div>
          <div>
            <p className="text-base font-semibold" style={{ color: ORANGE_DARK }}>
              Speed Math Test
            </p>
            <p className="mt-1 text-sm leading-6 text-gray-600">
              Enter your details and choose your class group on the main screen to
              begin your test.
            </p>
          </div>
        </div>

        {/* soft round shape at the bottom */}
        <div className="pointer-events-none absolute -bottom-24 -left-24 h-72 w-72 rounded-full bg-orange-100/70" />
      </aside>

      {/* MAIN */}
      <main className="relative flex flex-1 items-center justify-center px-4 py-4">
        {/* maths doodles (right side, big screens only) */}
        <svg
          className="pointer-events-none absolute right-6 top-6 hidden h-[560px] w-[260px] xl:block"
          viewBox="0 0 260 560"
          fill="none"
          stroke="#F3C6A5"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <text x="70" y="90" fontSize="84" fill="#F3C6A5" stroke="none" fontFamily="Georgia, serif">π</text>
          <circle cx="215" cy="150" r="22" fill="#F9DEC8" stroke="none" />
          <path d="M60 190 L60 330 L190 330 Z" />
          <path d="M60 310 L80 310 L80 330" strokeWidth="2" />
          <text x="130" y="250" fontSize="22" fill="#F3C6A5" stroke="none" fontStyle="italic" fontFamily="Georgia, serif">c</text>
          <text x="38" y="268" fontSize="22" fill="#F3C6A5" stroke="none" fontStyle="italic" fontFamily="Georgia, serif">a</text>
          <text x="118" y="356" fontSize="22" fill="#F3C6A5" stroke="none" fontStyle="italic" fontFamily="Georgia, serif">b</text>
          <text x="20" y="410" fontSize="34" fill="#F3C6A5" stroke="none">+</text>
          <text x="80" y="420" fontSize="26" fill="#F3C6A5" stroke="none" fontStyle="italic" fontFamily="Georgia, serif">a² + b² = c²</text>
          <path d="M40 470 L40 540 M40 540 L130 540" />
          <path d="M40 535 C70 530 80 480 125 470" />
          <text x="150" y="500" fontSize="34" fill="#F3C6A5" stroke="none">÷</text>
          <text x="140" y="548" fontSize="34" fill="#F3C6A5" stroke="none" fontFamily="Georgia, serif">√x</text>
        </svg>

        <form
          onSubmit={onSubmit}
          noValidate
          autoComplete="off"
          className="relative z-10 w-full max-w-[600px] rounded-2xl border border-orange-100 bg-white p-5 shadow-lg sm:px-8 sm:py-6"
        >
          {/* heading */}
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-orange-100">
              <User size={24} style={{ color: ORANGE_DARK }} />
            </div>
            <div className="h-9 w-0.5 shrink-0" style={{ backgroundColor: ORANGE }} />
            <div>
              <h1 className="text-xl font-bold sm:text-2xl" style={{ color: ORANGE_DARK }}>
                Let’s Get Started
              </h1>
              <p className="text-sm text-gray-600">
                Fill in your details and choose your class group to begin.
              </p>
            </div>
          </div>

          <Field icon={User} label="Name" error={entryErrors.name}>
            <input
              type="text"
              name="sm-student-name"
              autoComplete="off"
              value={entryForm.name}
              onChange={(e) => setValue("name", e.target.value)}
              placeholder="Enter your full name"
              className={`${inputBase} ${border("name")}`}
            />
          </Field>

          <Field icon={Mail} label="Email" error={entryErrors.email}>
            <input
              type="email"
              name="sm-student-email"
              autoComplete="off"
              value={entryForm.email}
              onChange={(e) => setValue("email", e.target.value)}
              placeholder="Enter your email address"
              className={`${inputBase} ${border("email")}`}
            />
          </Field>

          <Field icon={Phone} label="Mobile Number" error={entryErrors.phone}>
            <input
              type="tel"
              name="sm-student-phone"
              autoComplete="off"
              value={entryForm.phone}
              onChange={(e) => setValue("phone", e.target.value)}
              placeholder="Enter your mobile number"
              className={`${inputBase} ${border("phone")}`}
            />
          </Field>

          <Field icon={Users} label="Choose your class group" error={entryErrors.group}>
            <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Class group">
              {groupOptions.map((g) => {
                const selected = entryForm.group === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setValue("group", g.id)}
                    className={`flex w-full flex-col items-start justify-center gap-0.5 rounded-lg border px-3 py-2 text-left transition ${
                      selected
                        ? "border-orange-500 bg-orange-50 ring-2 ring-orange-200"
                        : entryErrors.group
                          ? "border-red-300 bg-white hover:border-orange-300"
                          : "border-gray-300 bg-white hover:border-orange-300"
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <span
                        className="flex h-5 w-5 items-center justify-center rounded-full border-2"
                        style={{ borderColor: selected ? ORANGE : "#9CA3AF" }}
                      >
                        {selected && (
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: ORANGE }}
                          />
                        )}
                      </span>
                      <span className="text-[15px] font-medium text-gray-800">{g.name}</span>
                    </span>
                    {g.available && g.questions ? (
                      <span className="pl-7 text-xs text-gray-500">
                        {g.questions} Qs
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </Field>

          <button
            type="submit"
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg px-4 py-3 text-base font-semibold text-white shadow-md transition"
            style={{ backgroundColor: ORANGE }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = ORANGE_DARK)}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = ORANGE)}
          >
            Continue <ArrowRight size={18} />
          </button>
        </form>
      </main>
    </div>
  );
}
