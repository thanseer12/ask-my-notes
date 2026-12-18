import { useCallback, useEffect, useRef, useState } from "react";
import "./App.css";

const API = import.meta.env.PROD ? "/api" : "http://localhost:8001";


const STARTER_PROMPTS = [
  {
    label: "Core Summary",
    prompt: "Summarize the main ideas and key takeaways from my notes.",
  },
  {
    label: "Key Concepts",
    prompt: "What important terms, rules, or concepts are explained in these documents?",
  },
  {
    label: "Actionable Steps",
    prompt: "List any recommended practices or step-by-step guidelines mentioned.",
  },
];

/** Groups source metadata by filename with deduplicated, sorted page numbers. */
function groupSources(sources = []) {
  const byFile = new Map();
  for (const item of sources) {
    if (!item?.source) continue;
    if (!byFile.has(item.source)) {
      byFile.set(item.source, new Set());
    }
    if (item.page !== undefined && item.page !== null) {
      byFile.get(item.source).add(item.page);
    }
  }
  return Array.from(byFile.entries()).map(([source, pagesSet]) => ({
    source,
    pages: Array.from(pagesSet).sort((a, b) => a - b),
  }));
}

function App() {
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [copiedId, setCopiedId] = useState(null);
  const [uploadedFiles, setUploadedFiles] = useState([]);
  const [indexStatus, setIndexStatus] = useState({
    online: null,
    pieces: null,
  });
  const [theme, setTheme] = useState(() => {
    return localStorage.getItem("amn-theme") || "paper";
  });

  const threadEndRef = useRef(null);
  const fileInputRef = useRef(null);
  const textareaRef = useRef(null);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch(`${API}/`);
      if (!res.ok) throw new Error("Status error");
      const data = await res.json();
      setIndexStatus({
        online: data.status === "running",
        pieces: typeof data.pieces === "number" ? data.pieces : null,
      });
    } catch {
      setIndexStatus({ online: false, pieces: null });
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch(`${API}/`)
      .then((res) => {
        if (!res.ok) throw new Error("Status error");
        return res.json();
      })
      .then((data) => {
        if (!active) return;
        setIndexStatus({
          online: data.status === "running",
          pieces: typeof data.pieces === "number" ? data.pieces : null,
        });
      })
      .catch(() => {
        if (!active) return;
        setIndexStatus({ online: false, pieces: null });
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("amn-theme", theme);
  }, [theme]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  function addMessage(msg) {
    setMessages((prev) => [
      ...prev,
      { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, ...msg },
    ]);
  }

  async function submitQuestion(textToAsk) {
    const trimmed = textToAsk.trim();
    if (!trimmed || loading) return;

    addMessage({ role: "user", text: trimmed });
    setQuestion("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
    setLoading(true);

    try {
      const res = await fetch(`${API}/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: trimmed }),
      });
      if (!res.ok) throw new Error("Server error");
      const data = await res.json();
      addMessage({
        role: "bot",
        text: data.answer,
        sources: data.sources || [],
      });
    } catch {
      addMessage({
        role: "bot",
        text: "Could not reach the backend server at localhost:8000. Make sure FastAPI is running.",
        isError: true,
      });
      setIndexStatus((prev) => ({ ...prev, online: false }));
    } finally {
      setLoading(false);
    }
  }

  function handleFormSubmit(e) {
    e.preventDefault();
    submitQuestion(question);
  }

  function handleKeyDown(e) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submitQuestion(question);
    }
  }

  function handleTextareaChange(e) {
    setQuestion(e.target.value);
    e.target.style.height = "auto";
    e.target.style.height = `${Math.min(e.target.scrollHeight, 150)}px`;
  }

  async function uploadPdfFile(file) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      addMessage({
        role: "bot",
        text: `Skipped "${file.name}" — only .pdf files are supported.`,
        isError: true,
      });
      return;
    }

    const form = new FormData();
    form.append("file", file);
    setUploading(true);

    try {
      const res = await fetch(`${API}/upload`, { method: "POST", body: form });
      if (!res.ok) throw new Error("Upload error");
      const data = await res.json();
      setUploadedFiles((prev) =>
        prev.includes(file.name) ? prev : [file.name, ...prev]
      );
      addMessage({
        role: "bot",
        text: data.message,
        isSystem: true,
      });
      fetchStatus();
    } catch {
      addMessage({
        role: "bot",
        text: `Failed to upload "${file.name}". Check that the backend is running.`,
        isError: true,
      });
    } finally {
      setUploading(false);
    }
  }

  function handleFileChange(e) {
    const file = e.target.files?.[0];
    if (file) uploadPdfFile(file);
    e.target.value = "";
  }

  function handleDrop(e) {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) uploadPdfFile(file);
  }

  async function copyAnswer(id, text) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard API unavailable in non-secure context
    }
  }

  function toggleTheme() {
    setTheme((prev) => (prev === "paper" ? "night" : "paper"));
  }

  const statusLabel =
    indexStatus.online === null
      ? "Connecting…"
      : indexStatus.online
        ? "Index Ready"
        : "Backend Offline";

  return (
    <div
      className={`studio ${dragActive ? "is-dragging" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          setDragActive(false);
        }
      }}
      onDrop={handleDrop}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf"
        hidden
        onChange={handleFileChange}
      />

      {/* LEFT SIDEBAR: ARCHIVE DESK */}
      <aside className="desk-sidebar">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
              <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
              <path d="M8 7h8M8 11h6" />
            </svg>
          </div>
          <div>
            <h1 className="brand-title">Ask My Notes</h1>
            <p className="brand-sub">Personal PDF Archive</p>
          </div>
        </div>

        <section className="index-card" aria-label="Knowledge Base Status">
          <div className="index-card-top">
            <span
              className={`status-pill ${
                indexStatus.online === true
                  ? "online"
                  : indexStatus.online === false
                    ? "offline"
                    : "pending"
              }`}
            >
              <span className="status-dot" />
              {statusLabel}
            </span>
            <button
              type="button"
              className="icon-btn"
              onClick={fetchStatus}
              title="Refresh index count"
              aria-label="Refresh index count"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                <polyline points="21 3 21 9 15 9" />
              </svg>
            </button>
          </div>
          <div className="index-metric">
            <span className="metric-value">
              {indexStatus.pieces !== null ? indexStatus.pieces : "—"}
            </span>
            <span className="metric-label">indexed text pieces</span>
          </div>
        </section>

        <button
          type="button"
          className={`dropzone ${uploading ? "is-busy" : ""}`}
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
        >
          <div className="dropzone-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <path d="M12 18v-6M9 15l3-3 3 3" />
            </svg>
          </div>
          <span className="dropzone-title">
            {uploading ? "Indexing PDF…" : "Add PDF to Library"}
          </span>
          <span className="dropzone-hint">Drop a file anywhere or click to browse</span>
        </button>

        {uploadedFiles.length > 0 && (
          <section className="session-files">
            <h2 className="section-label">Added This Session</h2>
            <ul>
              {uploadedFiles.map((name) => (
                <li key={name} title={name}>
                  <span className="file-dot" />
                  <span className="file-name">{name}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="desk-footer">
          <p>
            Grounded Q&amp;A: answers are generated strictly from your indexed PDFs with page
            citations.
          </p>
        </div>
      </aside>

      {/* RIGHT WORKSPACE: NOTEBOOK CANVAS */}
      <main className="canvas">
        <header className="topbar">
          <div className="topbar-left">
            <span className="mobile-brand">Ask My Notes</span>
            <span className="thread-badge">
              {messages.length === 0
                ? "Ready for inquiry"
                : `${messages.filter((m) => m.role === "user").length} question${
                    messages.filter((m) => m.role === "user").length === 1 ? "" : "s"
                  }`}
            </span>
          </div>

          <div className="topbar-actions">
            <button
              type="button"
              className="pill-btn mobile-upload-btn"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
            >
              {uploading ? "Indexing…" : "+ PDF"}
            </button>

            {messages.length > 0 && (
              <button
                type="button"
                className="pill-btn"
                onClick={() => setMessages([])}
                title="Clear conversation"
              >
                New Thread
              </button>
            )}

            <button
              type="button"
              className="pill-btn theme-btn"
              onClick={toggleTheme}
              title={`Switch to ${theme === "paper" ? "Night Desk" : "Archival Paper"} theme`}
            >
              {theme === "paper" ? "☾ Night Desk" : "☀ Paper"}
            </button>
          </div>
        </header>

        <div className="thread">
          {messages.length === 0 ? (
            <div className="empty-hero">
              <div className="hero-kicker">Notebook Inquiry</div>
              <h2 className="hero-heading">
                Ask anything inside your <em>personal notes</em>.
              </h2>
              <p className="hero-copy">
                Every response searches your indexed PDFs and cites the exact document and page
                number.
              </p>

              <div className="starter-grid">
                {STARTER_PROMPTS.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    className="starter-card"
                    onClick={() => submitQuestion(item.prompt)}
                  >
                    <span className="starter-tag">{item.label}</span>
                    <span className="starter-text">{item.prompt}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="messages-wrap">
              {messages.map((m) => {
                const grouped = m.sources ? groupSources(m.sources) : [];
                return (
                  <article
                    key={m.id}
                    className={`entry ${m.role} ${m.isError ? "is-error" : ""} ${
                      m.isSystem ? "is-system" : ""
                    }`}
                  >
                    <div className="entry-meta">
                      <span className="entry-author">
                        {m.role === "user"
                          ? "You"
                          : m.isSystem
                            ? "Archive Indexer"
                            : "Notes Assistant"}
                      </span>
                      {m.role === "bot" && !m.isError && !m.isSystem && (
                        <button
                          type="button"
                          className="copy-btn"
                          onClick={() => copyAnswer(m.id, m.text)}
                        >
                          {copiedId === m.id ? "Copied ✓" : "Copy"}
                        </button>
                      )}
                    </div>

                    <div className="entry-body">{m.text}</div>

                    {grouped.length > 0 && (
                      <div className="citations" aria-label="Sources">
                        {grouped.map((g) => (
                          <span key={g.source} className="citation-chip">
                            <svg
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              aria-hidden="true"
                            >
                              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                              <polyline points="14 2 14 8 20 8" />
                            </svg>
                            <span>{g.source}</span>
                            {g.pages.length > 0 && (
                              <span className="citation-pages">
                                p.{g.pages.join(", ")}
                              </span>
                            )}
                          </span>
                        ))}
                      </div>
                    )}
                  </article>
                );
              })}

              {loading && (
                <article className="entry bot is-thinking" aria-live="polite">
                  <div className="entry-meta">
                    <span className="entry-author">Notes Assistant</span>
                  </div>
                  <div className="thinking-dots">
                    <span />
                    <span />
                    <span />
                    <span className="thinking-label">Searching your notes…</span>
                  </div>
                </article>
              )}

              <div ref={threadEndRef} />
            </div>
          )}
        </div>

        <div className="composer-dock">
          <form className="composer" onSubmit={handleFormSubmit}>
            <button
              type="button"
              className="attach-btn"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              title="Upload a PDF"
              aria-label="Upload a PDF"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
              </svg>
            </button>

            <textarea
              ref={textareaRef}
              rows={1}
              value={question}
              onChange={handleTextareaChange}
              onKeyDown={handleKeyDown}
              placeholder="Ask a question about your PDFs…"
              aria-label="Ask a question about your PDFs"
            />

            <button
              type="submit"
              className="send-btn"
              disabled={loading || !question.trim()}
              aria-label="Send question"
            >
              <span>Ask</span>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M5 12h14M13 5l7 7-7 7" />
              </svg>
            </button>
          </form>
        </div>
      </main>

      {dragActive && (
        <div className="drag-overlay" aria-hidden="true">
          <div className="drag-overlay-box">
            <strong>Drop PDF to Index</strong>
            <span>It will be chunked and added to your searchable notes.</span>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
