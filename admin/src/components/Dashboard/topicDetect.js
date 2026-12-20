/* =========================================================
   TOPIC DETECTION  (reads a question and names its MAIN topic)

   Used in two places:
   - when a CSV is uploaded (Dashboard): every question gets a topic and the
     admin sees the summary and can change any of them before saving
   - in the Report Card: tests that were uploaded earlier (no topic saved)
     are read the same way

   The 7 main topics (only these names are ever used):
   ========================================================= */
export const TOPICS = [
  "Number Sense & Number Theory",
  "Arithmetic & Powers",
  "Fractions & Decimals",
  "Percentages, Ratio & Money",
  "Algebra & Patterns",
  "Measurement & Geometry",
  "Logic & Mental Speed",
];

/* short names for small spaces (charts) */
export const TOPIC_SHORT = {
  "Number Sense & Number Theory": "Number Sense",
  "Arithmetic & Powers": "Arithmetic",
  "Fractions & Decimals": "Fractions",
  "Percentages, Ratio & Money": "Percent & Ratio",
  "Algebra & Patterns": "Algebra",
  "Measurement & Geometry": "Measurement",
  "Logic & Mental Speed": "Logic",
};

const [NUM, ARITH, FRAC, PCT, ALG, MEAS, LOGIC] = TOPICS;

const norm = (s) =>
  String(s ?? "")
    .toLowerCase()
    .replace(/[−–—]/g, "-")
    .replace(/×/g, "x")
    .replace(/÷/g, "/")
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/√/g, " sqrt ")
    .replace(/\s+/g, " ")
    .trim();

/* Rules are checked from the top; the first one that matches decides.
   Each rule is [topic, regular expression]. */
const RULES = [
  // 1. thinking / memory / puzzle questions
  [LOGIC, /flash ?card|speed challenge|true or false|\btrue\b.*\bfalse\b|puzzle|clue|mystery|analog|:: |does not belong|doesn'?t belong|odd one|odd man|mirror|reflect|how many different ways|who (is|has|scored|came)|deduc|riddle|grid|drag and drop|memory|remember|from memory/],
  // 2. clear measurement words (checked before percentage, so "a tank 40% full" stays measurement)
  [MEAS, /km\/h|\bkm\b|speed|distance|litre|liter|\bml\b|volume|capacity|\btank\b|cylinder|radius|diameter|circumference|\barea\b|perimeter|triangle|rectangle|\bcircles?\b(?!\s+(the|number|each|all|one))|\bangle|\bpi\b|\btrain\b|journey/],
  // 2. percentage, ratio, money
  [PCT, /%|percent|ratio|proportion|profit|loss|discount|interest|cost price|selling price|\bsells?\b|\bsold\b|\bbuys?\b|\bbought\b|per annum|p\.a\.|\brs\.?\s*\d|₹|\$\s*\d|\bdollars?\b|\bcost\b|\bprice\b|\bearns?\b|\bpaid?\b|\bsaves?\b/],
  // 3. other measurement words (units, time, shapes)
  [MEAS, /\bmetres?\b|\bmeters?\b|\bcm\b|\bmm\b|\bkg\b|\bgrams?\b|\b\d+\s?g\b|square cm|shape|\bclock\b|o'clock|\bminutes?\b|\bhours?\b|\bseconds?\b|\bweeks?\b|\bdays?\b/],
  // 3b. ordering numbers (before fractions/decimals so '0.5, 0.45' ordering stays number sense)
  [NUM, /smallest|largest|ascending|descending|order these|put these|arrange/],
  // 4. algebra, patterns, sequences
  [ALG, /simultaneous|\bages?\b|twice as|times as (old|many)|\bolder\b|\byounger\b|equation|expand|simplify|formula|t\(n\)|\bterm\b|sequence|pattern|series|what comes next|next (two )?(terms?|numbers?)|\bunknown\b|solve for|find the value of [a-z]\b|\b[a-z]\s*=\s*-?\d|\d[a-z]\b(?!m)|\b[a-z]\^\d|\([a-z]\s*[+-]|[a-z]\s*[+-]\s*\d+\)|\bx\s*[+-]\s*[a-z0-9]|\b\d+x\b|\bn\b\s*=|nth|(?:^|[\s(])-?\d+(?:\s*,\s*-?\d+){3,}.*(?:___|\?|_)/],
  // 5. powers, roots (arithmetic)
  [ARITH, /\^|sqrt|square root|cube root|\bpower\b|exponent|\bindex\b|\bsquared\b|\bcubed\b|bodmas|pemdas|integer/],
  // 6. fractions and decimals
  [FRAC, /\d+\/\d+|fraction|decimal|\d\.\d|numerator|denominator|half of|quarter|third of|mixed number|\bhalf\b/],
  // 7. number sense and number theory
  [NUM, /\blcm\b|\bhcf\b|\bgcd\b|\bprime\b|\bfactors?\b|\bmultiples?\b|divisible|divisib|\beven number\b|\bodd number\b|\bdigit|place value|\btens\b|\bones\b|\bhundreds\b|\bthousands\b|expanded|round(ed|ing)? (off|to)|nearest|largest number|smallest number|greatest|\blargest\b|\bsmallest\b|ascending|descending|order these|put these|arrange|count the|write the number|number name|in words|missing numbers?|before|after|between|>|<|\bcompare\b|greater|less than|more than|skip count/],
  // 8. plain calculation: + - x / with numbers, repeated addition, sharing equally
  [ARITH, /\d\s*[+\-x*\/]\s*[-(]?\d|[(]\s*-?\d|\badd\b|\bsubtract\b|\bmultiply\b|\bdivide\b|\bsum\b|\bdifference\b|\bproduct\b|\bquotient\b|\bremainder\b|\bin all\b|\btotal\b|\bshar(e|ing)\b|\beach\b|\bgroups?\b|repeated addition|how many (more|left|are|in all)|\bgives?\b|\bleft\b/],
];

/* Returns one of TOPICS, or "" when the question gives no clue. */
export const detectTopic = (question) => {
  const t = norm(question);
  if (!t) return "";
  for (const [topic, re] of RULES) if (re.test(t)) return topic;
  return "";
};

/* Topic of every question of a list: the saved topic (CSV "Section"/"Topic" column or
   the admin's choice) wins; otherwise the question is read. Returns [{topic, auto}] */
export const topicsOfQuestions = (questions) =>
  (Array.isArray(questions) ? questions : []).map((q) => {
    const saved = String(q?.section || "").trim();
    if (saved) return { topic: saved, auto: false };
    return { topic: detectTopic(q?.question), auto: true };
  });

/* A short summary for the upload screen: [{topic, count, numbers:[1,2,..]}] */
export const summarizeTopics = (list) => {
  const map = new Map();
  list.forEach((t, i) => {
    const name = t.topic || "Not sure";
    const e = map.get(name) || { topic: name, count: 0, numbers: [] };
    e.count += 1;
    e.numbers.push(i + 1);
    map.set(name, e);
  });
  const order = (n) => (TOPICS.indexOf(n) === -1 ? 99 : TOPICS.indexOf(n));
  return Array.from(map.values()).sort((a, b) => order(a.topic) - order(b.topic));
};