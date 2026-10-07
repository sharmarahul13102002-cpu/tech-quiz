import React, { useState, useEffect, useRef } from "react";
import {
  Trash2,
  Clock,
  FileText,
  Search,
  Calendar,
  CheckCircle,
  Plus,
  X,
} from "lucide-react";
import { listPageStyles } from "../../assets/dummyStyles";
import { useApi } from "../../services/api/api.js";

const ListPage = () => {
  // API call
  const { request } = useApi();

  const [confirmDelete, setConfirmDelete] = useState({
    open: false,
    techId: null,
    techName: "",
  });

  // Real quiz data
  const [technologies, setTechnologies] = useState([]);

  const [searchTerm, setSearchTerm] = useState("");
  const [animateBorder, setAnimateBorder] = useState(false);

  const [toast, setToast] = useState({
    visible: false,
    message: "",
    type: "success",
  });

  const toastTimerRef = useRef(null);

  // =====================================================
  // FETCH QUIZZES
  // =====================================================
  useEffect(() => {
    const loadQuizzes = async () => {
      try {
        const data = await request("/admin/quizzes");

        const formatted = data.map((q) => ({
          id: q._id,

          // technology removed
          // grade is now used
          name: q.grade || "Unnamed Grade",

          timeLimit: q.timeLimit || 0,

          questions: q.totalQuestions || 0,

          uploadDate: q.createdAt,

          color: "bg-linear-to-r from-cyan-500 to-blue-500",

          status: "active",

          stars: 4.5,
        }));

        setTechnologies(formatted);
      } catch (err) {
        console.log("FETCH ERROR:", err);
      }
    };

    loadQuizzes();
  }, []);

  // =====================================================
  // ANIMATION + CLEANUP
  // =====================================================
  useEffect(() => {
    setAnimateBorder(true);

    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // =====================================================
  // DELETE QUIZ
  // =====================================================
  const deleteTechnology = async (id) => {
    try {
      const techToDelete = technologies.find((t) => t.id === id);

      await request(`/admin/quiz/${id}`, "DELETE");

      setTechnologies((prev) =>
        prev.filter((tech) => tech.id !== id)
      );

      setToast({
        visible: true,
        message: `${techToDelete?.name || "Quiz"} deleted`,
        type: "success",
      });
    } catch (err) {
      console.error("DELETE ERROR:", err);
    }
  };

  // =====================================================
  // CLOSE TOAST
  // =====================================================
  const closeToast = () => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }

    setToast((t) => ({
      ...t,
      visible: false,
    }));
  };

  // =====================================================
  // FORMAT DATE
  // =====================================================
  const formatUploadDate = (dateString) => {
    if (!dateString) {
      return "—";
    }

    const date = new Date(dateString);

    if (isNaN(date.getTime())) {
      return "—";
    }

    const day = date.getDate();
    const month = date.toLocaleString("en-US", {
      month: "short",
    });
    const year = date.getFullYear();

    return `${day} ${month}, ${year}`;
  };

  // =====================================================
  // SEARCH
  // =====================================================
  const filteredTechnologies = technologies.filter((tech) => {
    const techName = tech.name || "";

    const matchesSearch = techName
      .toLowerCase()
      .includes(searchTerm.toLowerCase());

    return matchesSearch;
  });

  return (
    <div className={listPageStyles.page}>
      {/* Custom animations */}
      <style>{listPageStyles.customCSS}</style>

      <div className={listPageStyles.container}>
        {/* Header */}
        <div className={listPageStyles.headerWrapper}>
          <div className={listPageStyles.headerInner}>
            <h1 className={listPageStyles.title}>SPEED MATH</h1>

            <p className={listPageStyles.subtitle}>
              Create, manage and review quizzes with an intuitive
              responsive layout.
            </p>
          </div>

          {/* Search Bar */}
          <div className={listPageStyles.searchContainer}>
            <div
              className={`${listPageStyles.animatedBorderBase} ${
                animateBorder
                  ? listPageStyles.animatedBorderActive
                  : ""
              }`}
              aria-hidden
            />

            <div className={listPageStyles.inputWrapper}>
              <div className="relative">
                <Search className={listPageStyles.searchIcon} />

                <input
                  type="text"
                  placeholder="Search grades / classes..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className={`${listPageStyles.inputBase} ${listPageStyles.inputBorder}`}
                />
              </div>
            </div>
          </div>

          {/* Toast Notification */}
          <div
            aria-live="polite"
            className={listPageStyles.toastContainer}
          >
            <div
              className={`${listPageStyles.toastOuter} ${
                toast.visible
                  ? listPageStyles.toastVisible
                  : listPageStyles.toastHidden
              }`}
            >
              <div className={listPageStyles.toastInner}>
                <div className={listPageStyles.toastIconBox}>
                  <CheckCircle
                    className={listPageStyles.toastIcon}
                  />
                </div>

                <div className="flex-1">
                  <p className={listPageStyles.toastMessage}>
                    {toast.message}
                  </p>
                </div>

                <button
                  onClick={closeToast}
                  className={listPageStyles.toastClose}
                  aria-label="Close notification"
                >
                  <X
                    className={listPageStyles.toastCloseIcon}
                  />
                </button>
              </div>
            </div>
          </div>

          {/* =====================================================
              QUIZ / GRADE GRID
          ===================================================== */}
          <div className={listPageStyles.grid}>
            {filteredTechnologies.map((tech, index) => (
              <div
                key={tech.id}
                className={listPageStyles.cardGroup}
                style={{
                  animationDelay: `${index * 70}ms`,
                }}
              >
                <div className={listPageStyles.card}>
                  {/* Card Header */}
                  <div
                    className={`${listPageStyles.cardHeader} ${tech.color}`}
                  >
                    <div
                      className={
                        listPageStyles.cardHeaderInner
                      }
                    >
                      <div
                        className={
                          listPageStyles.cardHeaderLeft
                        }
                      >
                        <div
                          className={
                            listPageStyles.iconWrapper
                          }
                        >
                          <FileText className="w-5 h-5 md:w-6 md:h-6" />
                        </div>

                        <div className="min-w-0">
                          <h3
                            className={
                              listPageStyles.techName
                            }
                          >
                            {tech.name}
                          </h3>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Card Body */}
                  <div className={listPageStyles.cardBody}>
                    <div
                      className={
                        listPageStyles.cardBodyContent
                      }
                    >
                      {/* Time and Questions */}
                      <div
                        className={
                          listPageStyles.statsGrid
                        }
                      >
                        {/* Time */}
                        <div
                          className={`${listPageStyles.statCardBase} ${listPageStyles.statCardTime}`}
                        >
                          <div className="flex items-center gap-3">
                            <div
                              className={`${listPageStyles.statIconBox} ${listPageStyles.statIconBoxBlue}`}
                            >
                              <Clock
                                className={`${listPageStyles.statIcon} ${listPageStyles.statIconBlue}`}
                              />
                            </div>

                            <div>
                              <p
                                className={
                                  listPageStyles.statLabel
                                }
                              >
                                Time
                              </p>

                              <p
                                className={
                                  listPageStyles.statValue
                                }
                              >
                                {tech.timeLimit} min
                              </p>
                            </div>
                          </div>
                        </div>

                        {/* Questions */}
                        <div
                          className={`${listPageStyles.statCardBase} ${listPageStyles.statCardQuestions}`}
                        >
                          <div className="flex items-center gap-3">
                            <div
                              className={`${listPageStyles.statIconBox} ${listPageStyles.statIconBoxEmerald}`}
                            >
                              <FileText
                                className={`${listPageStyles.statIcon} ${listPageStyles.statIconEmerald}`}
                              />
                            </div>

                            <div>
                              <p
                                className={
                                  listPageStyles.statLabel
                                }
                              >
                                Questions
                              </p>

                              <p
                                className={
                                  listPageStyles.statValue
                                }
                              >
                                {tech.questions}
                              </p>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Upload Date */}
                      <div
                        className={`${listPageStyles.statCardBase} ${listPageStyles.statCardDate}`}
                      >
                        <div className="flex items-center gap-3">
                          <div
                            className={`${listPageStyles.statIconBox} ${listPageStyles.statIconBoxPurple}`}
                          >
                            <Calendar
                              className={`${listPageStyles.statIcon} ${listPageStyles.statIconPurple}`}
                            />
                          </div>

                          <div>
                            <p
                              className={
                                listPageStyles.statLabel
                              }
                            >
                              Uploaded
                            </p>

                            <p
                              className={
                                listPageStyles.statValue
                              }
                            >
                              {formatUploadDate(
                                tech.uploadDate
                              )}
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Card Footer */}
                    <div
                      className={
                        listPageStyles.cardFooter
                      }
                    >
                      <div className="flex items-center gap-3">
                        <button
                          onClick={() =>
                            setConfirmDelete({
                              open: true,
                              techId: tech.id,
                              techName: tech.name,
                            })
                          }
                          className={
                            listPageStyles.deleteButton
                          }
                        >
                          <Trash2
                            className={
                              listPageStyles.trashIcon
                            }
                          />

                          <span
                            className={
                              listPageStyles.deleteText
                            }
                          >
                            Delete
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* =====================================================
              EMPTY STATE
          ===================================================== */}
          {filteredTechnologies.length === 0 && (
            <div
              className={
                listPageStyles.emptyContainer
              }
            >
              <div
                className={
                  listPageStyles.emptyBlurWrapper
                }
              >
                <div
                  className={
                    listPageStyles.emptyBlurCircle
                  }
                />
              </div>

              <div
                className={
                  listPageStyles.emptyContent
                }
              >
                <div
                  className={
                    listPageStyles.emptyIconBox
                  }
                >
                  <FileText
                    className={
                      listPageStyles.emptyIcon
                    }
                  />
                </div>

                <h3
                  className={
                    listPageStyles.emptyTitle
                  }
                >
                  No quizzes found
                </h3>

                <p
                  className={
                    listPageStyles.emptyText
                  }
                >
                  {searchTerm
                    ? "Try adjusting your search to find what you're looking for."
                    : "Get started by creating your first quiz."}
                </p>

                <a
                  href="/dashboard"
                  className={
                    listPageStyles.emptyButton
                  }
                >
                  <Plus
                    className={
                      listPageStyles.emptyButtonIcon
                    }
                  />

                  <span
                    className={
                      listPageStyles.emptyButtonText
                    }
                  >
                    Create First Quiz
                  </span>
                </a>
              </div>
            </div>
          )}

          {/* =====================================================
              CONFIRM DELETE MODAL
          ===================================================== */}
          {confirmDelete.open && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
              <div className="bg-white rounded-2xl p-6 w-[90%] max-w-md shadow-xl">
                <h3 className="text-lg font-semibold mb-2">
                  Delete Quiz?
                </h3>

                <p className="text-sm text-gray-600 mb-6">
                  Are you sure you want to delete{" "}
                  <span className="font-semibold">
                    {confirmDelete.techName}
                  </span>
                  ? This action cannot be undone.
                </p>

                <div className="flex justify-end gap-3">
                  {/* Cancel */}
                  <button
                    onClick={() =>
                      setConfirmDelete({
                        open: false,
                        techId: null,
                        techName: "",
                      })
                    }
                    className="px-4 py-2 rounded-lg border"
                  >
                    Cancel
                  </button>

                  {/* Confirm Delete */}
                  <button
                    onClick={() => {
                      deleteTechnology(
                        confirmDelete.techId
                      );

                      setConfirmDelete({
                        open: false,
                        techId: null,
                        techName: "",
                      });
                    }}
                    className="px-4 py-2 rounded-lg bg-red-500 text-white"
                  >
                    Delete
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ListPage;