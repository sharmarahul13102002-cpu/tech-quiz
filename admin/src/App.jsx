import React from "react";
import { Routes, Route, Link, useLocation } from "react-router-dom";

import Home from "./pages/Home/Home";
import List from "./pages/List/List";
import DashboardPage from "./pages/Dashboard/DashboardPage";

import { useUser } from "@clerk/react";


// ===============================
// PROTECTED ROUTE
// ===============================
function RequireAuth({ children }) {
  const { isLoaded, isSignedIn } = useUser();
  const location = useLocation();

  // Clerk is still loading
  if (!isLoaded) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-sm text-gray-600">
          Loading...
        </div>
      </div>
    );
  }

  // User is not logged in
  if (!isSignedIn) {
    return (
      <div
        className="
          min-h-screen
          font-mono
          flex
          items-center
          justify-center
          bg-linear-to-b
          from-purple-50
          via-white
          to-purple-100
          px-4
        "
      >
        <div className="text-center">

          <p
            className="
              text-emerald-800
              font-semibold
              text-lg
              sm:text-2xl
              mb-4
            "
          >
            Please sign in to view this page
          </p>

          <div className="flex justify-center">

            <Link
              to="/"
              state={{ from: location }}
              className="
                px-4
                py-2
                text-sm
                rounded-full
                bg-purple-600
                text-white
                shadow-sm
                hover:bg-purple-700
                hover:shadow-md
                transition-all
                duration-300
              "
            >
              HOME
            </Link>

          </div>

        </div>
      </div>
    );
  }

  return children;
}


// ===============================
// APP
// ===============================
const App = () => {
  return (
    <Routes>

      {/* =========================
          HOME
      ========================= */}
      <Route
        path="/"
        element={<Home />}
      />


      {/* =========================
          ADMIN DASHBOARD
      ========================= */}
      <Route
        path="/dashboard"
        element={
          <RequireAuth>
            <DashboardPage />
          </RequireAuth>
        }
      />


      {/* =========================
          LIST QUIZ
          IMPORTANT:
          Navbar uses /list-quiz
      ========================= */}
      <Route
        path="/list-quiz"
        element={
          <RequireAuth>
            <List />
          </RequireAuth>
        }
      />


      {/* =========================
          OPTIONAL OLD ROUTE
          Keeps /list working too
      ========================= */}
      <Route
        path="/list"
        element={
          <RequireAuth>
            <List />
          </RequireAuth>
        }
      />

    </Routes>
  );
};

export default App;