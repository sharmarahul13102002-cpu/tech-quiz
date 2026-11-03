// ==========================================
// Class-by-class curriculum, by class group (the same groups used in Enrollment).
//
// Source: "Speed Math Curriculum - Curriculum structure G3 and G4" sheet,
// Foundational course (Levels 1-5), 2 classes per week. Test classes are left out.
// To add a class group, add one more entry to CURRICULUM below.
//
// The class dates, live links and attendance come from the database (see classEngine.js).
// This file only holds the module names and the class topics.
// ==========================================

const FOUNDATION_G34 = {
  stage: "Foundation",
  levels: "Levels 1–5",
  // from / to are class numbers (inclusive). "topics" are the main topics shown on the learning path.
  modules: [
    {
      num: 1, tag: "Module 1", name: "Number Sense", from: 1, to: 5,
      topics: ["Number sense", "Place value", "Decomposition of numbers", "Patterns in numbers", "Number puzzles"],
    },
    {
      num: 2, tag: "Module 2", name: "Addition", from: 6, to: 9,
      topics: ["Introduction to addition", "Without regrouping", "With regrouping"],
    },
    {
      num: 3, tag: "Module 3", name: "Subtraction", from: 10, to: 13,
      topics: ["Introduction to subtraction", "Without regrouping", "With regrouping"],
    },
    {
      num: 4, tag: "Module 4", name: "Multiplication", from: 14, to: 19,
      topics: ["Repeated addition and patterns", "Multiplication tables", "2D × 1D and 3D × 1D"],
    },
    {
      num: 5, tag: "Module 5", name: "Division", from: 20, to: 24,
      topics: ["Division as repeated subtraction", "Long division (2D ÷ 1D)"],
    },
    {
      num: 6, tag: "Wrap-up", name: "Puzzles and Games", from: 25, to: 25,
      topics: ["Number puzzles and games"],
    },
  ],
  // Only teaching classes are listed. Tests and review tests are not shown on the dashboard.
  topics: [
    "Number sense fundamentals",
    "Place value (units to millions)",
    "Decomposition of numbers",
    "Patterns in numbers",
    "Number puzzles",
    "Introduction to addition",
    "Addition (without regrouping)",
    "Addition (with regrouping)",
    "Addition practice",
    "Introduction to subtraction",
    "Subtraction (without regrouping)",
    "Subtraction (with regrouping)",
    "Subtraction practice",
    "Repeated addition and patterns",
    "Multiplication tables (intro)",
    "Multiplication table practice I",
    "Introduction to multiplication",
    "Multiplication (2D × 1D, 3D × 1D)",
    "Multiplication practice",
    "Division and repeated subtraction",
    "Multiplication table practice II",
    "Introduction to long division",
    "Long division (2D ÷ 1D)",
    "Long division practice",
    "Number puzzles and games II",
  ],
};

// Class group -> curriculum. Groups that are not listed here yet have no class plan.
export const CURRICULUM = {
  "3-4": FOUNDATION_G34,
};

export const hasCurriculum = (group) => !!CURRICULUM[group];