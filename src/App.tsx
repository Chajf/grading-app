import { type ReactNode, useEffect, useMemo, useState } from "react";
import DOMPurify from "dompurify";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { BarChart3, ChevronLeft, ChevronRight, Database, Download, FolderOpen, RefreshCw, Save } from "lucide-react";
import {
  exportReport,
  getNotebook,
  getQueue,
  getReports,
  isTauriRuntime,
  saveGrade,
  scanSubmissions,
  selectRootFolder,
} from "./api";
import { buildGrade, makeSubmissionTitle, statusLabel, summarizeReports } from "./lib/grading";
import { isImageMime, mimeText, sourceToString } from "./lib/notebook";
import { buildGroupOverview } from "./lib/overview";
import { resolveSelectedIndexAfterRefresh } from "./lib/queue";
import type { ExportFormat, NotebookCellOutput, NotebookDocument, QueueFilters, ReportRow, Submission } from "./types";

const DEFAULT_PENALTY_PER_WEEK = 1;
const TAURI_DEV_HINT = "Tryb przeglądarkowy pokazuje tylko frontend. Aby skanować lokalne foldery i korzystać z SQLite, uruchom `npm run tauri:dev`.";
const STATUS_FILTERS: Array<{ value: QueueFilters["status"]; label: string }> = [
  { value: "all", label: "Wszystkie" },
  { value: "ungraded", label: "Nieocenione" },
  { value: "in_progress", label: "W trakcie" },
  { value: "graded", label: "Ocenione" },
  { value: "missing_file", label: "Brak pliku" },
  { value: "late", label: "Spóźnione" },
];
type AppView = "overview" | "grading";

function App() {
  const tauriRuntime = isTauriRuntime();
  const [activeView, setActiveView] = useState<AppView>("grading");
  const [rootPath, setRootPath] = useState("");
  const [filters, setFilters] = useState<QueueFilters>({ mode: "by_lab", status: "all" });
  const [allSubmissions, setAllSubmissions] = useState<Submission[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [notebook, setNotebook] = useState<NotebookDocument | null>(null);
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const selectedSubmission = submissions[selectedIndex] ?? null;
  const labs = useMemo(() => Array.from(new Set(allSubmissions.map((item) => item.assignmentLab))).sort(), [allSubmissions]);
  const students = useMemo(
    () =>
      Array.from(new Map(allSubmissions.map((item) => [item.studentId, item.studentName])).entries()).sort((a, b) =>
        a[1].localeCompare(b[1], "pl"),
      ),
    [allSubmissions],
  );
  const analytics = useMemo(() => summarizeReports(reports), [reports]);
  const groupOverview = useMemo(() => buildGroupOverview(allSubmissions), [allSubmissions]);

  async function refreshQueue(
    nextFilters = filters,
    selection: { selectedId?: number | null; fallbackIndex?: number } = {},
  ) {
    if (!tauriRuntime) {
      setMessage(TAURI_DEV_HINT);
      return;
    }
    setLoading(true);
    try {
      const queue = await getQueue(nextFilters);
      const selectedId = selection.selectedId === undefined ? selectedSubmission?.id ?? null : selection.selectedId;
      const fallbackIndex = selection.fallbackIndex ?? selectedIndex;
      setSubmissions(queue);
      setSelectedIndex(resolveSelectedIndexAfterRefresh(queue, selectedId, fallbackIndex));
      setMessage(`Załadowano ${queue.length} zgłoszeń.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setLoading(false);
    }
  }

  async function refreshReports() {
    if (!tauriRuntime) return;
    try {
      setReports(await getReports("all"));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    }
  }

  async function refreshAllSubmissions() {
    if (!tauriRuntime) return;
    setAllSubmissions(await getQueue({ mode: "by_lab", status: "all" }));
  }

  async function chooseFolder() {
    if (!tauriRuntime) {
      setMessage(TAURI_DEV_HINT);
      return;
    }
    const selected = await selectRootFolder();
    if (!selected) return;
    setRootPath(selected);
    await runScan(selected);
  }

  async function runScan(path = rootPath) {
    if (!tauriRuntime) {
      setMessage(TAURI_DEV_HINT);
      return;
    }
    if (!path) {
      setMessage("Wybierz folder z pracami.");
      return;
    }
    setLoading(true);
    try {
      const scanned = await scanSubmissions(path);
      setAllSubmissions(scanned);
      setSubmissions(scanned);
      setSelectedIndex(0);
      setMessage(`Zindeksowano ${scanned.length} zgłoszeń.`);
      await refreshReports();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!selectedSubmission?.notebookPath) {
      setNotebook(null);
      return;
    }
    getNotebook(selectedSubmission.notebookPath)
      .then(setNotebook)
      .catch((error) => {
        setNotebook(null);
        setMessage(error instanceof Error ? error.message : String(error));
      });
  }, [selectedSubmission?.notebookPath]);

  useEffect(() => {
    refreshReports();
  }, []);

  function updateFilters(next: QueueFilters) {
    setFilters(next);
    refreshQueue(next, { selectedId: selectedSubmission?.id ?? null, fallbackIndex: selectedIndex });
  }

  function updateQueueMode(mode: QueueFilters["mode"]) {
    updateFilters({
      ...filters,
      mode,
      lab: mode === "by_lab" ? filters.lab : undefined,
      studentId: mode === "by_student" ? filters.studentId : undefined,
    });
  }

  async function handleExport(format: ExportFormat) {
    if (!tauriRuntime) {
      setMessage(TAURI_DEV_HINT);
      return;
    }
    try {
      const path = await exportReport("all", format);
      setMessage(`Wyeksportowano raport: ${path}`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    }
  }

  function goToGroup(groupName: string) {
    const nextFilters: QueueFilters = { mode: "by_lab", lab: groupName, status: "all" };
    setActiveView("grading");
    setFilters(nextFilters);
    refreshQueue(nextFilters, { selectedId: null, fallbackIndex: 0 });
  }

  function goToStudent(studentId: number) {
    const nextFilters: QueueFilters = { mode: "by_student", studentId, status: "all" };
    setActiveView("grading");
    setFilters(nextFilters);
    refreshQueue(nextFilters, { selectedId: null, fallbackIndex: 0 });
  }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <header className="brand">
          <Database size={22} />
          <div>
            <h1>Grading App</h1>
            <p>Notebooki Jupyter i oceny lokalne</p>
          </div>
        </header>

        <nav className="app-tabs" aria-label="Widoki aplikacji">
          <button type="button" className={activeView === "grading" ? "app-tab active" : "app-tab"} onClick={() => setActiveView("grading")}>
            Ocenianie
          </button>
          <button type="button" className={activeView === "overview" ? "app-tab active" : "app-tab"} onClick={() => setActiveView("overview")}>
            Przegląd grup
          </button>
        </nav>

        <section className="toolbar">
          <button type="button" onClick={chooseFolder} disabled={!tauriRuntime}>
            <FolderOpen size={18} />
            Folder prac
          </button>
          <button type="button" onClick={() => runScan()} disabled={!tauriRuntime || !rootPath || loading}>
            <RefreshCw size={18} />
            Skanuj
          </button>
        </section>

        {!tauriRuntime ? <div className="runtime-notice">{TAURI_DEV_HINT}</div> : null}

        <label className="field">
          <span>Folder</span>
          <input value={rootPath} onChange={(event) => setRootPath(event.target.value)} placeholder="/sciezka/do/prace" />
        </label>

        {activeView === "grading" ? (
          <>
            <section className="filters">
              <FilterGroup label="Kolejka">
                <FilterButton active={filters.mode === "by_lab"} onClick={() => updateQueueMode("by_lab")}>
                  Po laboratorium
                </FilterButton>
                <FilterButton active={filters.mode === "by_student"} onClick={() => updateQueueMode("by_student")}>
                  Po studencie
                </FilterButton>
              </FilterGroup>
              {filters.mode === "by_lab" ? (
                <FilterGroup label="Laboratorium">
                  <FilterButton active={!filters.lab} onClick={() => updateFilters({ ...filters, lab: undefined })}>
                    Wszystkie
                  </FilterButton>
                  {labs.map((lab) => (
                    <FilterButton key={lab} active={filters.lab === lab} onClick={() => updateFilters({ ...filters, lab })}>
                      {lab}
                    </FilterButton>
                  ))}
                </FilterGroup>
              ) : (
                <FilterGroup label="Student" scroll>
                  <FilterButton active={!filters.studentId} onClick={() => updateFilters({ ...filters, studentId: undefined })}>
                    Wszyscy
                  </FilterButton>
                  {students.map(([id, name]) => (
                    <FilterButton key={id} active={filters.studentId === id} onClick={() => updateFilters({ ...filters, studentId: id })}>
                      {name}
                    </FilterButton>
                  ))}
                </FilterGroup>
              )}
              <FilterGroup label="Status">
                {STATUS_FILTERS.map((status) => (
                  <FilterButton
                    key={status.value}
                    active={(filters.status ?? "all") === status.value}
                    onClick={() => updateFilters({ ...filters, status: status.value })}
                  >
                    {status.label}
                  </FilterButton>
                ))}
              </FilterGroup>
            </section>

            <nav className="submission-list" aria-label="Zgłoszenia">
              {submissions.map((submission, index) => (
                <button
                  type="button"
                  className={index === selectedIndex ? "submission-item active" : "submission-item"}
                  key={submission.id}
                  onClick={() => setSelectedIndex(index)}
                >
                  <strong>{submission.studentName}</strong>
                  <span>
                    {submission.groupName} / {submission.assignmentLab}
                  </span>
                  <em>{statusLabel(submission.status)}</em>
                </button>
              ))}
            </nav>
          </>
        ) : (
          <div className="sidebar-summary">
            <strong>{groupOverview.length}</strong>
            <span>grup w przeglądzie</span>
            <strong>{allSubmissions.length}</strong>
            <span>prac po ostatnim skanie</span>
          </div>
        )}
      </aside>

      {activeView === "grading" ? (
        <GradingView
          analytics={analytics}
          filters={filters}
          handleExport={handleExport}
          message={message}
          notebook={notebook}
          refreshQueue={refreshQueue}
          refreshReports={refreshReports}
          refreshAllSubmissions={refreshAllSubmissions}
          reports={reports}
          selectedIndex={selectedIndex}
          selectedSubmission={selectedSubmission}
          setSelectedIndex={setSelectedIndex}
          submissions={submissions}
          tauriRuntime={tauriRuntime}
        />
      ) : (
        <OverviewView groups={groupOverview} message={message} onGroupSelect={goToGroup} onStudentSelect={goToStudent} />
      )}
    </main>
  );
}

function GradingView({
  analytics,
  filters,
  handleExport,
  message,
  notebook,
  refreshQueue,
  refreshReports,
  refreshAllSubmissions,
  reports,
  selectedIndex,
  selectedSubmission,
  setSelectedIndex,
  submissions,
  tauriRuntime,
}: {
  analytics: ReturnType<typeof summarizeReports>;
  filters: QueueFilters;
  handleExport: (format: ExportFormat) => Promise<void>;
  message: string;
  notebook: NotebookDocument | null;
  refreshQueue: (
    nextFilters?: QueueFilters,
    selection?: { selectedId?: number | null; fallbackIndex?: number },
  ) => Promise<void>;
  refreshReports: () => Promise<void>;
  refreshAllSubmissions: () => Promise<void>;
  reports: ReportRow[];
  selectedIndex: number;
  selectedSubmission: Submission | null;
  setSelectedIndex: (index: number) => void;
  submissions: Submission[];
  tauriRuntime: boolean;
}) {
  return (
    <section className="workspace">
      <header className="workspace-header">
        <div>
          <h2>{selectedSubmission ? makeSubmissionTitle(selectedSubmission) : "Brak wybranego zgłoszenia"}</h2>
          <p>{selectedSubmission?.notebookPath ?? "Wybierz folder i zeskanuj prace."}</p>
        </div>
        <div className="nav-buttons">
          <button type="button" onClick={() => setSelectedIndex(Math.max(0, selectedIndex - 1))} disabled={selectedIndex === 0}>
            <ChevronLeft size={18} />
          </button>
          <span>
            {submissions.length === 0 ? 0 : selectedIndex + 1} / {submissions.length}
          </span>
          <button
            type="button"
            onClick={() => setSelectedIndex(Math.min(submissions.length - 1, selectedIndex + 1))}
            disabled={selectedIndex >= submissions.length - 1}
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </header>

      {message ? <div className="message">{message}</div> : null}

      <div className="content-grid">
        <section className="notebook-panel">{notebook ? <NotebookView notebook={notebook} /> : <EmptyNotebook submission={selectedSubmission} />}</section>
        <aside className="grading-panel">
          {selectedSubmission ? (
            <GradePanel
              submission={selectedSubmission}
              tauriRuntime={tauriRuntime}
              onSaved={async () => {
                await refreshQueue(filters, { selectedId: selectedSubmission.id, fallbackIndex: selectedIndex });
                await refreshAllSubmissions();
                await refreshReports();
              }}
            />
          ) : null}
          <ReportsPanel reports={reports} analytics={analytics} onExport={handleExport} />
        </aside>
      </div>
    </section>
  );
}

function OverviewView({
  groups,
  message,
  onGroupSelect,
  onStudentSelect,
}: {
  groups: ReturnType<typeof buildGroupOverview>;
  message: string;
  onGroupSelect: (groupName: string) => void;
  onStudentSelect: (studentId: number) => void;
}) {
  return (
    <section className="workspace overview-workspace">
      <header className="workspace-header">
        <div>
          <h2>Przegląd grup</h2>
          <p>Grupy laboratoryjne, studenci i status oceniania.</p>
        </div>
      </header>

      {message ? <div className="message">{message}</div> : null}

      <div className="overview-panel">
        {groups.length === 0 ? (
          <div className="empty-state">
            <h3>Brak danych do przeglądu</h3>
            <p>Wybierz folder i zeskanuj prace, aby zobaczyć grupy oraz studentów.</p>
          </div>
        ) : (
          groups.map((group) => (
            <section className="group-section" key={group.groupId}>
              <header className="group-header">
                <button type="button" className="group-title" onClick={() => onGroupSelect(group.groupName)}>
                  {group.groupName}
                </button>
                <OverviewStats
                  averageFinalScore={group.averageFinalScore}
                  graded={group.graded}
                  late={group.late}
                  missing={group.missing}
                  total={group.total}
                  ungraded={group.ungraded}
                />
              </header>
              <div className="overview-table" role="table" aria-label={`Studenci w ${group.groupName}`}>
                <div className="overview-row overview-row-head" role="row">
                  <span>Student</span>
                  <span>Prace</span>
                  <span>Ocenione</span>
                  <span>Nieocenione</span>
                  <span>Braki</span>
                  <span>Spóźnione</span>
                  <span>Średnia</span>
                </div>
                {group.students.map((student) => (
                  <button type="button" className="overview-row student-row" key={student.studentId} onClick={() => onStudentSelect(student.studentId)}>
                    <span>{student.studentName}</span>
                    <span>{student.total}</span>
                    <span>{student.graded}</span>
                    <span>{student.ungraded}</span>
                    <span>{student.missing}</span>
                    <span>{student.late}</span>
                    <span>{formatScore(student.averageFinalScore)}</span>
                  </button>
                ))}
              </div>
            </section>
          ))
        )}
      </div>
    </section>
  );
}

function OverviewStats({
  averageFinalScore,
  graded,
  late,
  missing,
  total,
  ungraded,
}: {
  averageFinalScore: number | null;
  graded: number;
  late: number;
  missing: number;
  total: number;
  ungraded: number;
}) {
  return (
    <dl className="overview-stats">
      <div>
        <dt>Prace</dt>
        <dd>{total}</dd>
      </div>
      <div>
        <dt>Ocenione</dt>
        <dd>{graded}</dd>
      </div>
      <div>
        <dt>Nieocenione</dt>
        <dd>{ungraded}</dd>
      </div>
      <div>
        <dt>Braki</dt>
        <dd>{missing}</dd>
      </div>
      <div>
        <dt>Spóźnione</dt>
        <dd>{late}</dd>
      </div>
      <div>
        <dt>Średnia</dt>
        <dd>{formatScore(averageFinalScore)}</dd>
      </div>
    </dl>
  );
}

function formatScore(value: number | null): string {
  return value === null ? "-" : value.toFixed(2);
}

function FilterGroup({ children, label, scroll = false }: { children: ReactNode; label: string; scroll?: boolean }) {
  return (
    <div className="filter-group">
      <span>{label}</span>
      <div className={scroll ? "filter-options scroll" : "filter-options"}>{children}</div>
    </div>
  );
}

function FilterButton({ active, children, onClick }: { active: boolean; children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" className={active ? "filter-option active" : "filter-option"} onClick={onClick}>
      {children}
    </button>
  );
}

function EmptyNotebook({ submission }: { submission: Submission | null }) {
  return (
    <div className="empty-state">
      <h3>{submission?.status === "missing_file" ? "Brak pliku notebooka" : "Brak podglądu"}</h3>
      <p>{submission ? "Dla tego zgłoszenia nie znaleziono pliku .ipynb." : "Po skanowaniu wybierz zgłoszenie z kolejki."}</p>
    </div>
  );
}

function NotebookView({ notebook }: { notebook: NotebookDocument }) {
  return (
    <article className="notebook">
      {notebook.cells.map((cell, index) => {
        if (cell.cell_type === "markdown") {
          return (
            <section className="cell markdown-cell" key={index}>
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {sourceToString(cell.source)}
              </ReactMarkdown>
            </section>
          );
        }
        if (cell.cell_type === "code") {
          return (
            <section className="cell code-cell" key={index}>
              <div className="code-head">In [{cell.execution_count ?? " "}]:</div>
              <pre>
                <code>{highlightCode(sourceToString(cell.source))}</code>
              </pre>
              {cell.outputs?.map((output, outputIndex) => <OutputView output={output} key={outputIndex} />)}
            </section>
          );
        }
        return (
          <section className="cell raw-cell" key={index}>
            <pre>{sourceToString(cell.source)}</pre>
          </section>
        );
      })}
    </article>
  );
}

function highlightCode(source: string) {
  const keywords = new Set([
    "and",
    "as",
    "class",
    "def",
    "elif",
    "else",
    "False",
    "for",
    "from",
    "if",
    "import",
    "in",
    "is",
    "lambda",
    "None",
    "not",
    "or",
    "pass",
    "return",
    "True",
    "while",
    "with",
  ]);
  const pattern = /(#.*$|"(?:\\.|[^"])*"|'(?:\\.|[^'])*'|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/gm;
  const nodes = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(source)) !== null) {
    if (match.index > lastIndex) nodes.push(source.slice(lastIndex, match.index));
    const token = match[0];
    let className = "";
    if (token.startsWith("#")) className = "token-comment";
    else if (token.startsWith("\"") || token.startsWith("'")) className = "token-string";
    else if (/^\d/.test(token)) className = "token-number";
    else if (keywords.has(token)) className = "token-keyword";
    nodes.push(
      className ? (
        <span className={className} key={`${match.index}-${token}`}>
          {token}
        </span>
      ) : (
        token
      ),
    );
    lastIndex = match.index + token.length;
  }
  if (lastIndex < source.length) nodes.push(source.slice(lastIndex));
  return nodes;
}

function OutputView({ output }: { output: NotebookCellOutput }) {
  if (output.output_type === "error") {
    return (
      <pre className="output error-output">
        {[output.ename, output.evalue, ...(output.traceback ?? [])].filter(Boolean).join("\n")}
      </pre>
    );
  }
  if (output.data) {
    const html = mimeText(output.data["text/html"]);
    if (html) {
      return <div className="output html-output" dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(html) }} />;
    }
    const imageMime = Object.keys(output.data).find(isImageMime);
    if (imageMime) {
      return <img className="output-image" alt="Wynik komórki" src={`data:${imageMime};base64,${mimeText(output.data[imageMime])}`} />;
    }
    const plain = mimeText(output.data["text/plain"]);
    if (plain) return <pre className="output">{plain}</pre>;
  }
  const text = mimeText(output.text);
  return text ? <pre className="output">{text}</pre> : null;
}

function GradePanel({
  submission,
  tauriRuntime,
  onSaved,
}: {
  submission: Submission;
  tauriRuntime: boolean;
  onSaved: () => Promise<void>;
}) {
  const grade = submission.grade;
  const [rawScore, setRawScore] = useState(grade?.rawScore ?? 0);
  const [lateWeeks, setLateWeeks] = useState(grade?.lateWeeks ?? 0);
  const [penaltyPerWeek, setPenaltyPerWeek] = useState(grade?.penaltyPerWeek ?? DEFAULT_PENALTY_PER_WEEK);
  const [comment, setComment] = useState(grade?.comment ?? "");
  const calculated = buildGrade({ submissionId: submission.id, rawScore, lateWeeks, penaltyPerWeek, comment });

  useEffect(() => {
    setRawScore(grade?.rawScore ?? 0);
    setLateWeeks(grade?.lateWeeks ?? 0);
    setPenaltyPerWeek(grade?.penaltyPerWeek ?? DEFAULT_PENALTY_PER_WEEK);
    setComment(grade?.comment ?? "");
  }, [grade, submission.id]);

  async function submit() {
    if (!tauriRuntime) return;
    await saveGrade({ submissionId: submission.id, rawScore, lateWeeks, penaltyPerWeek, comment });
    await onSaved();
  }

  return (
    <section className="panel">
      <h3>Ocena</h3>
      <label className="field">
        <span>Punkty surowe 0-10</span>
        <input type="number" min={0} max={10} step={0.5} value={rawScore} onChange={(event) => setRawScore(Number(event.target.value))} />
      </label>
      <label className="field">
        <span>Spóźnienie w tygodniach</span>
        <input type="number" min={0} step={1} value={lateWeeks} onChange={(event) => setLateWeeks(Number(event.target.value))} />
      </label>
      <label className="field">
        <span>Kara za tydzień</span>
        <input type="number" min={0} step={0.5} value={penaltyPerWeek} onChange={(event) => setPenaltyPerWeek(Number(event.target.value))} />
      </label>
      <div className="score-summary">
        <span>Kara: {calculated.penalty.toFixed(2)}</span>
        <strong>Finalnie: {calculated.finalScore.toFixed(2)}</strong>
      </div>
      <label className="field">
        <span>Komentarz</span>
        <textarea value={comment} onChange={(event) => setComment(event.target.value)} rows={5} />
      </label>
      <button type="button" onClick={submit} disabled={!tauriRuntime || submission.status === "missing_file"}>
        <Save size={18} />
        Zapisz ocenę
      </button>
    </section>
  );
}

function ReportsPanel({
  reports,
  analytics,
  onExport,
}: {
  reports: ReportRow[];
  analytics: ReturnType<typeof summarizeReports>;
  onExport: (format: ExportFormat) => Promise<void>;
}) {
  return (
    <section className="panel">
      <h3>
        <BarChart3 size={18} />
        Analityka
      </h3>
      <dl className="metrics">
        <div>
          <dt>Wszystkie</dt>
          <dd>{analytics.total}</dd>
        </div>
        <div>
          <dt>Ocenione</dt>
          <dd>{analytics.graded}</dd>
        </div>
        <div>
          <dt>Braki</dt>
          <dd>{analytics.missing}</dd>
        </div>
        <div>
          <dt>Średnia</dt>
          <dd>{analytics.averageFinalScore?.toFixed(2) ?? "-"}</dd>
        </div>
      </dl>
      <div className="export-actions">
        <button type="button" onClick={() => onExport("csv")}>
          <Download size={18} />
          CSV
        </button>
        <button type="button" onClick={() => onExport("json")}>
          <Download size={18} />
          JSON
        </button>
      </div>
      <div className="mini-table">
        {reports.slice(0, 8).map((row, index) => (
          <div key={`${row.studentName}-${row.assignmentLab}-${index}`}>
            <span>{row.studentName}</span>
            <strong>{row.finalScore?.toFixed(2) ?? "-"}</strong>
          </div>
        ))}
      </div>
    </section>
  );
}

export default App;
