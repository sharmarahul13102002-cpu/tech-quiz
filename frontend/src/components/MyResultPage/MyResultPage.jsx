import React, { useEffect, useMemo, useState } from "react";
import {
  resultPageStyles,
  resultPageAnimations,
  getColorClass,
  colorClasses,
  getBadgeClasses,
  getBadgeText,
} from "../../assets/dummyStyles";
import { useApi } from "../../services/api/api.js";

const Badge = ({ percent }) => {
  const classes = getBadgeClasses(percent);
  const text = getBadgeText(percent);

  return <span className={classes}>{text}</span>;
};

export default function MyResultPage() {
  const { request } = useApi();
  const [results, setResults] = useState([]);

  // MongoDB _id ya id use karenge unique key ke liye
  const makeKey = (r) => `${r._id || r.id}||${r.title}`;
  
  const [openStates, setOpenStates] = useState({});
  const [showAll, setShowAll] = useState(false);

  // Jab bhi results load ya change ho, openStates ko properly sync karo
  useEffect(() => {
    if (results.length > 0) {
      setOpenStates(
        results.reduce((acc, r) => ({ ...acc, [makeKey(r)]: false }), {})
      );
    }
  }, [results]);

  const toggle = (k) => setOpenStates((s) => ({ ...s, [k]: !s[k] }));
  
  const toggleAll = () => {
    const to = !showAll;
    setShowAll(to);
    setOpenStates(
      results.reduce((acc, r) => ({ ...acc, [makeKey(r)]: to }), {}),
    );
  };

  const summary = useMemo(() => {
    const totalQs = results.reduce((s, r) => s + (r.totalQuestions || 0), 0);
    const totalCorrect = results.reduce((s, r) => s + (r.correct || 0), 0);
    const totalWrong = results.reduce((s, r) => s + (r.wrong || 0), 0);
    const totalTimeTaken = results.reduce((s, r) => s + (r.timeTaken || 0), 0);
    const pct = totalQs ? Math.round((totalCorrect / totalQs) * 100) : 0;
    return { totalQs, totalCorrect, totalWrong, totalTimeTaken, pct };
  }, [results]);

  // Call real API to fetch results on component mount
  useEffect(() => {
    const loadResults = async () => {
      try {
        const data = await request("/result/my-result");
        if (data && Array.isArray(data)) {
          const formatted = data.map((r) => ({
            ...r,
            title: `${(r.technology || "General").toUpperCase()} ${
              r.level ? r.level.charAt(0).toUpperCase() + r.level.slice(1) : ""
            }`,
          }));
          setResults(formatted);
        }
      } catch (err) {
        console.error("Failed to load user results:", err);
      }
    };

    loadResults();
  }, []);

  const { headingTitle } = useMemo(() => {
    const tracks = Array.from(
      new Set(
        results.map((r) => (r.title || "").split(" ")[0]).filter(Boolean),
      ),
    );
    let headingTitle = "Quiz Results";
    if (tracks.length === 1) {
      headingTitle = `Quiz Results — ${tracks[0]} Track`;
    } else if (tracks.length === 2) {
      headingTitle = `Quiz Results — ${tracks.join(" & ")} Tracks`;
    } else if (tracks.length > 2) {
      headingTitle = `Quiz Results — Multiple Tracks`;
    }
    return { headingTitle };
  }, [results]);

  const grouped = useMemo(() => {
    const map = {};
    results.forEach((r) => {
      const track = (r.title || "").split(" ")[0] || "General";
      if (!map[track]) map[track] = [];
      map[track].push(r);
    });
    return map;
  }, [results]);

  return (
    <div className={resultPageStyles.container}>
      <div className={resultPageStyles.innerContainer}>
        <header className={resultPageStyles.header}>
          <div className={resultPageStyles.headerBox}>
            <h1 className={resultPageStyles.headerTitle}>{headingTitle}</h1>
          </div>
        </header>

        {Object.keys(grouped).length === 0 ? (
          <div className="text-center py-12 text-gray-500">
            No results found for this account yet. Take a quiz to see your progress!
          </div>
        ) : (
          Object.entries(grouped).map(([track, items]) => (
            <section key={track} className={resultPageStyles.trackSection}>
              <div className={resultPageStyles.trackHeader}>
                <h2 className={resultPageStyles.trackTitle}>{track} Track</h2>
              </div>

              <div className={resultPageStyles.cardsGrid}>
                {items.map((r) => (
                  <StripCard
                    key={makeKey(r)}
                    item={r}
                    open={!!openStates[makeKey(r)]}
                    onToggle={() => toggle(makeKey(r))}
                  />
                ))}
              </div>
            </section>
          ))
        )}
      </div>

      <style jsx>{resultPageAnimations}</style>
    </div>
  );
}

function StripCard({ item, open, onToggle }) {
  const percent = item.totalQuestions
    ? Math.round((item.correct / item.totalQuestions) * 100)
    : 0;

  const colorKey = getColorClass(percent);
  const colors = colorClasses[colorKey];

  const formatDate = (dateString) => {
    if (!dateString) return "N/A";
    const date = new Date(dateString);
    const options = {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    };
    return date.toLocaleDateString("en-US", options);
  };

  const formatTimeTaken = (seconds) => {
    if (!seconds || seconds <= 0) return "0s";
    if (seconds < 60) return `${seconds}s`;
    if (seconds < 3600) {
      const mins = Math.floor(seconds / 60);
      const secs = seconds % 60;
      if (secs === 0) return `${mins}m`;
      return `${mins}m ${secs}s`;
    }
    const hours = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    return `${hours}h ${mins}m ${secs}s`;
  };

  return (
    <article onClick={onToggle} className={resultPageStyles.stripCard(colors)}>
      <div className={resultPageStyles.stripCardAccent(colors)}></div>

      <div className={resultPageStyles.stripCardContent}>
        <div className={resultPageStyles.stripCardTopRow}>
          <div className="flex items-center gap-3 min-w-0">
            <div className={resultPageStyles.stripCardIconContainer(colors)}>
              <span className={resultPageStyles.stripCardIconText}>
                {item.title.split(" ")[1]?.[0] || item.title[0]}
              </span>
            </div>
            <div className={resultPageStyles.stripCardTitleContainer}>
              <h3 className={resultPageStyles.stripCardTitle}>{item.title}</h3>
              <div className={resultPageStyles.stripCardSubtitle}>
                {item.totalQuestions} Questions
              </div>
            </div>
          </div>

          <div className={resultPageStyles.stripCardPercentContainer}>
            <div className={resultPageStyles.stripCardPercent(colors)}>
              {percent}%
            </div>
            <div className={resultPageStyles.stripCardBadgeContainer}>
              <Badge percent={percent} />
            </div>
          </div>
        </div>

        <div className={resultPageStyles.stripCardStatsRow}>
          <div className={resultPageStyles.stripCardStat(true, colors)}>
            <div className={resultPageStyles.stripCardStatNumber}>
              {item.correct}
            </div>
            <div className={resultPageStyles.stripCardStatLabel}>Correct</div>
          </div>
          <div className={resultPageStyles.stripCardStat(false, colors)}>
            <div className={resultPageStyles.stripCardStatNumber}>
              {item.wrong}
            </div>
            <div className={resultPageStyles.stripCardStatLabel}>Wrong</div>
          </div>
          <div className={resultPageStyles.stripCardStat(false, colors)}>
            <div className={resultPageStyles.stripCardStatNumber}>
              {item.totalQuestions - item.correct - item.wrong}
            </div>
            <div className={resultPageStyles.stripCardStatLabel}>
              Unattempted
            </div>
          </div>
        </div>

        <div className={resultPageStyles.stripCardDateTimeSection}>
          <div className={resultPageStyles.stripCardDateTimeGrid}>
            <div className={resultPageStyles.stripCardDateBox}>
              <div
                className={`${resultPageStyles.stripCardDateTimeLabel} ${resultPageStyles.stripCardDateLabel}`}
              >
                Date
              </div>
              <div
                className={`${resultPageStyles.stripCardDateTimeValue} ${resultPageStyles.stripCardDateValue}`}
              >
                {formatDate(item.startDate).split(",")[0]}
              </div>
            </div>
            <div className={resultPageStyles.stripCardTimeBox}>
              <div
                className={`${resultPageStyles.stripCardDateTimeLabel} ${resultPageStyles.stripCardTimeLabel}`}
              >
                Time Taken
              </div>
              <div
                className={`${resultPageStyles.stripCardDateTimeValue} ${resultPageStyles.stripCardTimeValue}`}
              >
                {formatTimeTaken(item.timeTaken)}
              </div>
            </div>
          </div>
          <div className={resultPageStyles.stripCardStartedAtBox}>
            <div className={resultPageStyles.stripCardStartedAtLabel}>
              Started At
            </div>
            <div className={resultPageStyles.stripCardStartedAtValue}>
              {formatDate(item.startDate).split(",")[1] || ""}
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}