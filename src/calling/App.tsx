import { InstallAppControl } from "./install";
import { CallingBrand, CallingDialog } from "./ui";
import type { OrderFollowUp } from "../../shared/orderFollowUp";
import { useEffect, useState, type FormEvent } from "react";
import {
  collection,
  doc,
  onSnapshot,
  query,
  limit,
  where,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import {
  Phone,
  CalendarDays,
  RefreshCw,
  Users,
  LogOut,
  CheckCircle2,
  Clock3,
  Search,
  Menu,
  MapPin,
  NotebookPen,
} from "lucide-react";
import { useAuth } from "../hooks";
import { salesDb } from "../firebase";
import {
  listenCalls,
  requestCallingCheck,
  saveCall,
  callingUsers,
  saveCallingUser,
  listenOrderFollowUps,
  removeOrderFollowUp,
  type CallTab,
} from "./service";
import {
  BRANCH_LABEL,
  CALLING_BRANCHES,
  callingBranches,
  indiaDate,
  paymentAge,
  callState,
  type CallingCustomer,
} from "../../shared/calling";
import type { Profile } from "../../shared/schema";
const money = (value: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(value);
const formatDate = (value: string) =>
  value
    ? new Date(value + "T00:00:00+05:30").toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        timeZone: "Asia/Kolkata",
      })
    : "—";
export default function CallingApp() {
  const { profile, loading, error } = useAuth();
  if (loading)
    return (
      <main className="calling-login">
        <CallingBrand />
        <h1>Opening FollowUp</h1>
        <p>Opening your calling workspace…</p>
      </main>
    );
  if (!profile) return <CallingLogin error={error} />;
  if (!["Admin", "Staff"].includes(profile.role)) return <UnsupportedAccount />;
  return (
    <CallingWorkspace
      key={JSON.stringify([
        profile.uid,
        profile.role,
        profile.callingBranchIds,
        profile.branchId,
      ])}
      profile={profile}
    />
  );
}
function UnsupportedAccount() {
  const { logout } = useAuth();
  return (
    <main className="calling-login">
      <h1>Calling access needs setup</h1>
      <p>
        Ask Admin to enable your Staff account and choose your calling branches.
      </p>
      <button onClick={() => void logout()}>Sign out</button>
    </main>
  );
}
function CallingLogin({ error }: { error: string }) {
  const { login } = useAuth();
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [loginMode, setLoginMode] = useState<"Staff" | "Admin">("Staff"),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      await login(email, password, loginMode);
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="calling-login">
      <CallingBrand />
      <InstallAppControl />
      <span className="calling-eyebrow">YOUR CALLING DESK</span>
      <h1>A clear next call.</h1>
      <p>Customer dues, payment dates and promises in one place.</p>
      <div
        className="calling-tabs calling-login-modes"
        aria-label="Sign-in type"
      >
        {(["Staff", "Admin"] as const).map((mode) => (
          <button
            type="button"
            key={mode}
            aria-pressed={loginMode === mode}
            className={loginMode === mode ? "selected" : "secondary"}
            onClick={() => {
              setLoginMode(mode);
              setPassword("");
              setMessage("");
            }}
          >
            {mode}
          </button>
        ))}
      </div>
      {loginMode === "Admin" && (
        <p>Sign in with your Salesapp Admin email and password.</p>
      )}
      <form onSubmit={submit}>
        <label>
          Email
          <input
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {(message || error) && (
          <p role="alert" className="calling-error">
            {message || error}
          </p>
        )}
        <button disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
    </main>
  );
}
function CallingWorkspace({ profile }: { profile: Profile }) {
  const { logout } = useAuth();
  const [page, setPage] = useState<"calls" | "followups" | "people">("calls");
  const [callTab, setCallTab] = useState<CallTab>("pending");
  const [branch, setBranch] = useState("all");
  const [menuOpen, setMenuOpen] = useState(false);
  function navigate(next: typeof page, tab?: CallTab) {
    setPage(next);
    if (tab) setCallTab(tab);
    setMenuOpen(false);
  }
  const [meta, setMeta] = useState<Record<string, any>>({}),
    [request, setRequest] = useState<Record<string, any>>({}),
    [error, setError] = useState(""),
    [checking, setChecking] = useState(false);
  useEffect(() => {
    const fail = (e: Error) => setError(e.message);
    const a = onSnapshot(
      doc(salesDb, "callingSyncState", "current"),
      (s) => setMeta(s.data() || {}),
      fail,
    );
    const b = onSnapshot(
      doc(salesDb, "callingCheckRequests", profile.uid),
      (s) => setRequest(s.data() || {}),
      fail,
    );
    return () => {
      a();
      b();
    };
  }, [profile.uid]);
  async function check() {
    setChecking(true);
    setError("");
    try {
      await requestCallingCheck();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setChecking(false);
    }
  }
  const waiting = request.status === "PENDING";
  return (
    <div className="calling-shell">
      <header className="calling-header">
        <CallingBrand />
        <div className="calling-identity">
          <span>
            {profile.name}
            <small>
              {profile.role} ·{" "}
              {callingBranches(profile)
                .map((b) => (b === "MASKI" ? "ASHOKA" : "SMPA"))
                .join(" + ") || "No branch"}
            </small>
          </span>
          <div className="calling-header-actions">
            {" "}
            <button
              className="calling-icon"
              aria-label="Open menu"
              aria-haspopup="dialog"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(true)}
            >
              <Menu size={23} />
            </button>
            <button
              className="calling-icon"
              aria-label="Sign out"
              title="Sign out"
              onClick={() => void logout()}
            >
              <LogOut size={22} />
            </button>
          </div>
        </div>
      </header>
      <div className="calling-sync">
        <div>
          <Clock3 size={18} />
          <span>
            <strong>
              {meta.lastReadTime
                ? "CISapp checked " +
                  new Date(meta.lastReadTime).toLocaleString("en-IN", {
                    timeZone: "Asia/Kolkata",
                    day: "2-digit",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  })
                : "Waiting for the first CISapp check"}
            </strong>
            <small>Automatic check daily at 12:00 PM IST</small>
          </span>
        </div>
        <button
          className="secondary"
          onClick={() => void check()}
          disabled={checking || waiting}
          aria-label={
            waiting
              ? "Check requested"
              : checking
                ? "Requesting…"
                : "Check latest amounts"
          }
        >
          <RefreshCw size={16} />
          <span className="calling-check-full">
            {waiting
              ? "Check requested"
              : checking
                ? "Requesting…"
                : "Check latest amounts"}
          </span>
          <span className="calling-check-short" aria-hidden="true">
            {waiting ? "Requested" : checking ? "Checking…" : "Check"}
          </span>
        </button>
      </div>
      {waiting && (
        <p role="status" className="calling-notice">
          Check requested. The background worker will refresh CISapp amounts;
          this usually takes a few minutes. You can continue calling.
        </p>
      )}
      {meta.status === "RUNNING" && (
        <p role="status" className="calling-notice">
          CISapp check in progress. Previous checked amounts remain visible
          until updated.
        </p>
      )}
      {(error || meta.status === "FAILED") && (
        <p role="alert" className="calling-error">
          {error ||
            meta.error ||
            "The latest source check failed. Previous amounts are still shown."}
        </p>
      )}
      <nav className="calling-main-nav" aria-label="Main navigation">
        <button
          aria-current={
            page === "calls" && callTab !== "promised" ? "page" : undefined
          }
          className={
            page === "calls" && callTab !== "promised"
              ? "selected"
              : "secondary"
          }
          onClick={() => navigate("calls", "pending")}
        >
          <Phone size={21} />
          <span>Calling list</span>
        </button>
        <button
          aria-current={
            page === "calls" && callTab === "promised" ? "page" : undefined
          }
          className={
            page === "calls" && callTab === "promised"
              ? "selected"
              : "secondary"
          }
          onClick={() => navigate("calls", "promised")}
        >
          <CalendarDays size={21} />
          <span>Promises</span>
        </button>
        <button
          aria-current={page === "followups" ? "page" : undefined}
          className={page === "followups" ? "selected" : "secondary"}
          onClick={() => navigate("followups")}
        >
          <NotebookPen size={21} />
          <span>Follow-ups</span>
        </button>
        {profile.role === "Admin" && (
          <button
            aria-current={page === "people" ? "page" : undefined}
            className={page === "people" ? "selected" : "secondary"}
            onClick={() => navigate("people")}
          >
            <Users size={21} />
            <span>Staff & access</span>
          </button>
        )}
      </nav>
      {menuOpen && (
        <CallingDialog
          titleId="calling-menu-title"
          onClose={() => setMenuOpen(false)}
          drawer
        >
          <CallingBrand />
          <h2 id="calling-menu-title">Your workspace</h2>
          <div className="calling-account">
            <strong>{profile.name}</strong>
            <p>
              {profile.role} ·{" "}
              {callingBranches(profile)
                .map((b) => BRANCH_LABEL[b])
                .join(" + ") || "No branch enabled"}
            </p>
          </div>
          <nav className="calling-drawer-nav" aria-label="Workspace menu">
            <button
              className="secondary"
              onClick={() => navigate("calls", "pending")}
            >
              <Phone size={20} />
              Calling list
            </button>
            <button
              className="secondary"
              onClick={() => navigate("calls", "promised")}
            >
              <CalendarDays size={20} />
              Promises on hold
            </button>
            <button className="secondary" onClick={() => navigate("followups")}>
              <NotebookPen size={20} />
              Order follow-ups
            </button>
            {profile.role === "Admin" && (
              <button className="secondary" onClick={() => navigate("people")}>
                <Users size={20} />
                Staff & access
              </button>
            )}
          </nav>
          <InstallAppControl />
          <p className="calling-drawer-note">
            Balances update daily at 12 PM IST. Use Check latest amounts when a
            recent payment needs checking.
          </p>
          <button
            className="secondary calling-signout"
            onClick={() => void logout()}
          >
            <LogOut size={19} />
            Sign out
          </button>
        </CallingDialog>
      )}
      {page === "calls" ? (
        <CallList
          key={callTab + branch}
          profile={profile}
          tab={callTab}
          setTab={setCallTab}
          branch={branch}
          setBranch={setBranch}
        />
      ) : page === "followups" ? (
        <OrderFollowUps profile={profile} />
      ) : (
        <People />
      )}
      <footer className="calling-footer">
        Payment balances come from CISapp. A promise holds calls until its date;
        only CISapp can confirm payment.
      </footer>
    </div>
  );
}
function CallList({
  profile,
  tab,
  setTab,
  branch,
  setBranch,
}: {
  profile: Profile;
  tab: CallTab;
  setTab: (tab: CallTab) => void;
  branch: string;
  setBranch: (branch: string) => void;
}) {
  const [day, setDay] = useState(indiaDate()),
    [search, setSearch] = useState("");
  const [rows, setRows] = useState<CallingCustomer[]>([]),
    [last, setLast] = useState<QueryDocumentSnapshot>(),
    [more, setMore] = useState(false),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [revision, setRevision] = useState(0);
  const [history, setHistory] = useState<
    Array<QueryDocumentSnapshot | undefined>
  >([undefined]);
  const [editing, setEditing] = useState<CallingCustomer>();
  const cursor = history.at(-1);
  const scope = JSON.stringify([
    profile.uid,
    profile.role,
    profile.callingBranchIds,
    profile.branchId,
  ]);
  useEffect(() => {
    const wake = () => setDay(indiaDate());
    const timer = setInterval(wake, 60000);
    window.addEventListener("focus", wake);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", wake);
    };
  }, []);
  useEffect(() => {
    setRows([]);
    setLoading(true);
    setError("");
    try {
      return listenCalls(
        profile,
        tab,
        cursor,
        day,
        branch,
        (data, last, more) => {
          setRows(data);
          setLast(last);
          setMore(more);
          setLoading(false);
        },
        (e) => {
          setRows([]);
          setError(e.message);
          setLoading(false);
        },
      );
    } catch (e) {
      setError((e as Error).message);
      setLoading(false);
    }
  }, [scope, tab, cursor, day, branch, revision]);
  function choose(next: CallTab) {
    setTab(next);
    setHistory([undefined]);
    setSearch("");
  }
  const visible = rows.filter((r) =>
    [r.name, r.area, r.phone].some((v) =>
      v.toLowerCase().includes(search.toLowerCase()),
    ),
  );
  return (
    <main>
      <div className="calling-page-heading">
        <div>
          <span className="calling-eyebrow">COLLECTIONS</span>
          <h1>
            {tab === "pending"
              ? "Payment follow-up"
              : tab === "promised"
                ? "Promises on hold"
                : "All overdue customers"}
          </h1>
          <p>Oldest payment first. Highest overdue for the same date.</p>
        </div>
        <button
          className="secondary calling-refresh"
          aria-label="Refresh list"
          onClick={() => setRevision((r) => r + 1)}
        >
          <RefreshCw size={16} />
          <span>Refresh list</span>
        </button>
      </div>
      <CallSummary
        rows={rows}
        day={day}
        loading={loading}
        page={history.length}
      />
      <label className="calling-search">
        <Search size={18} />
        <input
          aria-label="Search this page"
          placeholder="Search this page: name, area, phone"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
      <div className="calling-toolbar">
        <div className="calling-tabs">
          {(
            [
              ["pending", "Call now"],
              ["promised", "Promised"],
              ["all", "All overdue"],
            ] as const
          ).map(([value, label]) => (
            <button
              className={tab === value ? "selected" : "secondary"}
              key={value}
              onClick={() => choose(value)}
            >
              {label}
            </button>
          ))}
        </div>
        {callingBranches(profile).length > 1 && (
          <label className="calling-branch">
            <span className="sr-only">Branch</span>
            <select
              aria-label="Branch"
              value={branch}
              onChange={(e) => {
                setBranch(e.target.value);
                setHistory([undefined]);
              }}
            >
              <option value="all">
                {callingBranches(profile).length === 2
                  ? "Both branches"
                  : "My branch"}
              </option>
              {callingBranches(profile).map((b) => (
                <option key={b} value={b}>
                  {BRANCH_LABEL[b]}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {error && (
        <p role="alert" className="calling-error">
          {error}
        </p>
      )}
      {loading ? (
        <p role="status" className="calling-empty">
          Loading your calling list…
        </p>
      ) : !visible.length ? (
        <div className="calling-empty">
          <CheckCircle2 size={32} />
          <h2>
            {search
              ? "No matches on this page"
              : tab === "promised"
                ? "No promises on hold"
                : "No customers on this page"}
          </h2>
          <p>
            {tab === "pending"
              ? "Promises remain on hold until their date. Use Check latest amounts if a recent payment needs checking."
              : "Refresh the list to load the latest Salesapp records."}
          </p>
        </div>
      ) : (
        <div className="calling-list">
          {visible.map((row) => {
            const state = callState(row, day),
              age = paymentAge(row.lastPaymentDate, day);
            const phone = row.phone.replace(/[^+0-9]/g, "");
            return (
              <article className="calling-card" key={row.id}>
                <div className="calling-card-head">
                  <div>
                    <h2>{row.name}</h2>
                    <p>
                      <MapPin size={14} aria-hidden="true" />{" "}
                      {row.area || "Area not recorded"} ·{" "}
                      {BRANCH_LABEL[row.branchId]}
                    </p>
                  </div>
                  <span className={"calling-status " + state.toLowerCase()}>
                    {state === "PROMISED"
                      ? "Promised"
                      : state === "UNREACHABLE"
                        ? "Unreachable"
                        : "Call"}
                  </span>
                </div>
                <div className="calling-facts">
                  <div>
                    <span>OVERDUE AMOUNT</span>
                    <strong>{money(row.overdueAmount)}</strong>
                    <small>Total pending {money(row.totalPending)}</small>
                  </div>
                  <div>
                    <span>LAST PAYMENT</span>
                    <strong>
                      {age === null ? "No payment recorded" : age + " days ago"}
                    </strong>
                    <small>
                      {row.lastPaymentDate
                        ? formatDate(row.lastPaymentDate)
                        : "Call first · no recorded payment"}
                    </small>
                  </div>
                </div>
                {row.followUpStatus === "PROMISED" && (
                  <p
                    className={
                      "calling-promise " + (state === "CALL" ? "due" : "")
                    }
                  >
                    <CalendarDays size={16} />
                    {state === "CALL"
                      ? "Promise due — call again"
                      : "Calling on hold until"}{" "}
                    {formatDate(row.promiseDate)} · {money(row.promiseAmount)}{" "}
                    promised (reference)
                  </p>
                )}
                {row.notes && <p className="calling-note">{row.notes}</p>}
                {row.lastContactName && (
                  <small className="calling-last-contact">
                    Last response by {row.lastContactName}
                  </small>
                )}
                <div className="calling-actions">
                  {phone.length >= 7 ? (
                    <a
                      className="calling-dial"
                      aria-label={"Call " + row.name}
                      href={"tel:" + phone}
                    >
                      <span className="calling-phone-icon">
                        <Phone size={20} />
                      </span>
                      <span>{row.phone}</span>
                    </a>
                  ) : (
                    <span className="calling-no-phone">Phone not recorded</span>
                  )}
                  <button className="secondary" onClick={() => setEditing(row)}>
                    <NotebookPen size={17} />
                    Log call
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
      <div className="calling-pagination">
        <span>
          Page {history.length} · {rows.length} customers loaded
        </span>
        <div>
          <button
            className="secondary"
            disabled={history.length === 1 || loading}
            onClick={() => setHistory((h) => h.slice(0, -1))}
          >
            Previous
          </button>
          <button
            className="secondary"
            disabled={!more || loading}
            onClick={() => setHistory((h) => [...h, last])}
          >
            Next
          </button>
        </div>
      </div>
      {editing && (
        <FollowUp customer={editing} onClose={() => setEditing(undefined)} />
      )}
    </main>
  );
}
function CallSummary({
  rows,
  day,
  loading,
  page,
}: {
  rows: CallingCustomer[];
  day: string;
  loading: boolean;
  page: number;
}) {
  const pending = rows.reduce((sum, row) => sum + row.totalPending, 0);
  const due = rows.filter((row) => callState(row, day) !== "PROMISED").length;
  const promised = rows
    .filter((row) => row.followUpStatus === "PROMISED")
    .reduce((sum, row) => sum + row.promiseAmount, 0);
  return (
    <section className="calling-summary" aria-label="Current page summary">
      <div className="calling-summary-heading">
        <span>YOUR CURRENT PAGE</span>
        <span>
          Page {page} · {rows.length} customers
        </span>
      </div>
      <dl>
        <div>
          <dt>Total pending</dt>
          <dd>{loading ? "—" : money(pending)}</dd>
        </div>
        <div>
          <dt>Calls due</dt>
          <dd>{loading ? "—" : due}</dd>
        </div>
        <div>
          <dt>
            Promised <span className="sr-only">(reference only)</span>
          </dt>
          <dd>{loading ? "—" : money(promised)}</dd>
        </div>
      </dl>
    </section>
  );
}
function FollowUp({
  customer,
  onClose,
}: {
  customer: CallingCustomer;
  onClose: () => void;
}) {
  const [status, setStatus] = useState<"PROMISED" | "UNREACHABLE" | "CALL">(
      customer.followUpStatus,
    ),
    [date, setDate] = useState(customer.promiseDate || indiaDate()),
    [amount, setAmount] = useState(
      String(customer.promiseAmount || customer.overdueAmount),
    ),
    [notes, setNotes] = useState(customer.notes),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await saveCall(
        customer.id,
        status,
        status === "PROMISED" ? date : "",
        status === "PROMISED" ? Number(amount) : 0,
        notes,
        customer.revision,
      );
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <CallingDialog titleId="follow-title" onClose={onClose} busy={busy}>
      <h2 id="follow-title">Log call</h2>
      <p>
        {customer.name} · {money(customer.overdueAmount)} overdue
      </p>
      <form onSubmit={submit}>
        <label>
          Call outcome
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as typeof status)}
          >
            <option value="CALL">Call again</option>
            <option value="UNREACHABLE">Unreachable</option>
            <option value="PROMISED">Promised a date</option>
          </select>
        </label>
        {status === "PROMISED" && (
          <>
            <label>
              Promise date
              <input
                aria-label="Promise date"
                type="date"
                min={indiaDate()}
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
            <label>
              Promised amount (reference only)
              <input
                aria-label="Promised amount"
                type="number"
                min="0.01"
                step="0.01"
                max={Math.max(customer.totalPending, customer.promiseAmount)}
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </label>
            <p className="calling-notice">
              Hold calls until this date. If the latest CISapp check still shows
              overdue money, this customer returns to Call now on that date.
            </p>
          </>
        )}
        <label>
          Call notes (optional)
          <textarea
            maxLength={1000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </label>
        {error && (
          <p role="alert" className="calling-error">
            {error}
          </p>
        )}
        <div className="calling-dialog-actions">
          <button
            className="secondary"
            type="button"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </button>
          <button disabled={busy}>{busy ? "Saving…" : "Save follow-up"}</button>
        </div>
      </form>
    </CallingDialog>
  );
}
function People() {
  const [rows, setRows] = useState<Profile[]>([]),
    [edit, setEdit] = useState<Profile | null | undefined>(),
    [error, setError] = useState("");
  async function load() {
    try {
      setRows(await callingUsers());
    } catch (e) {
      setError((e as Error).message);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  return (
    <main>
      <div className="calling-page-heading">
        <div>
          <span className="calling-eyebrow">ADMINISTRATION</span>
          <h1>Staff & branch access</h1>
          <p>Enable SMPA, ASHOKA, or both for each caller.</p>
        </div>
        <button onClick={() => setEdit(null)}>
          <Users size={17} />
          Add Staff
        </button>
      </div>
      {error && (
        <p role="alert" className="calling-error">
          {error}
        </p>
      )}
      <div className="calling-people">
        {rows.map((u) => (
          <article className="calling-person" key={u.uid}>
            <div>
              <h2>{u.name}</h2>
              <p>{u.email}</p>
              <small>
                {u.role} ·{" "}
                {callingBranches(u)
                  .map((b) => BRANCH_LABEL[b])
                  .join(" + ") || "Calling access needs setup"}
              </small>
            </div>
            <span
              className={
                "calling-status " + (u.active ? "call" : "unreachable")
              }
            >
              {u.active ? "Enabled" : "Disabled"}
            </span>
            {u.role !== "Admin" ? (
              <button className="secondary" onClick={() => setEdit(u)}>
                Manage
              </button>
            ) : (
              <span className="calling-last-contact">Admin account</span>
            )}
          </article>
        ))}
      </div>
      <p className="calling-last-contact">
        Showing up to 100 existing accounts. Historical work is preserved.
      </p>
      {edit !== undefined && (
        <UserForm
          user={edit || undefined}
          onClose={() => setEdit(undefined)}
          onSaved={() => void load()}
        />
      )}
    </main>
  );
}
function UserForm({
  user,
  onClose,
  onSaved,
}: {
  user?: Profile;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(user?.name || ""),
    [email, setEmail] = useState(user?.email || ""),
    [password, setPassword] = useState(""),
    [role, setRole] = useState<"Admin" | "Staff">(
      user?.role === "Admin" ? "Admin" : "Staff",
    ),
    [branches, setBranches] = useState<string[]>(
      user
        ? callingBranches({ ...user, role: "Staff" })
        : [...CALLING_BRANCHES],
    ),
    [active, setActive] = useState(user?.active ?? true),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await saveCallingUser({
        uid: user?.uid,
        name,
        email,
        password,
        role,
        active,
        callingBranchIds: branches,
      });
      onSaved();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <CallingDialog titleId="user-title" onClose={onClose} busy={busy}>
      <h2 id="user-title">{user ? "Manage access" : "Add Staff"}</h2>
      <form onSubmit={submit}>
        <label>
          Name
          <input
            required
            maxLength={180}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label>
          Email
          <input
            type="email"
            required
            disabled={!!user}
            maxLength={254}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        {!user && (
          <label>
            Initial password
            <input
              type="password"
              required
              minLength={role === "Staff" ? 6 : 12}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
        )}
        <label>
          Role
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as typeof role)}
          >
            <option>Staff</option>
            <option>Admin</option>
          </select>
        </label>
        <fieldset>
          <legend>Calling branches</legend>
          {CALLING_BRANCHES.map((b) => (
            <label className="calling-checkbox" key={b}>
              <input
                type="checkbox"
                checked={branches.includes(b)}
                onChange={(e) =>
                  setBranches((v) =>
                    e.target.checked ? [...v, b] : v.filter((x) => x !== b),
                  )
                }
              />
              {BRANCH_LABEL[b]}
            </label>
          ))}
        </fieldset>
        <label className="calling-checkbox">
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
          />
          Access enabled
        </label>
        {error && (
          <p role="alert" className="calling-error">
            {error}
          </p>
        )}
        <div className="calling-dialog-actions">
          <button
            className="secondary"
            type="button"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </button>
          <button disabled={busy}>{busy ? "Saving…" : "Save access"}</button>
        </div>
      </form>
    </CallingDialog>
  );
}

function OrderFollowUps({ profile }: { profile: Profile }) {
  const [removed, setRemoved] = useState(false),
    [rows, setRows] = useState<OrderFollowUp[]>([]),
    [last, setLast] = useState<QueryDocumentSnapshot>(),
    [more, setMore] = useState(false),
    [history, setHistory] = useState<Array<QueryDocumentSnapshot | undefined>>([
      undefined,
    ]),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [selected, setSelected] = useState<OrderFollowUp>(),
    [busy, setBusy] = useState(false),
    [day, setDay] = useState(indiaDate());
  const cursor = history.at(-1);
  useEffect(() => {
    const tick = () => setDay(indiaDate());
    const timer = setInterval(tick, 60000);
    window.addEventListener("focus", tick);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", tick);
    };
  }, []);
  useEffect(() => {
    setLoading(true);
    setRows([]);
    try {
      return listenOrderFollowUps(
        profile,
        removed,
        cursor,
        (data, last, more) => {
          setRows(data);
          setLast(last);
          setMore(more);
          setLoading(false);
        },
        (e) => {
          setError(e.message);
          setLoading(false);
        },
      );
    } catch (e) {
      setError((e as Error).message);
      setLoading(false);
    }
  }, [profile.uid, removed, cursor]);
  async function confirm() {
    if (!selected) return;
    setBusy(true);
    try {
      await removeOrderFollowUp(selected.id, removed);
      setSelected(undefined);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main>
      <div className="calling-page-heading">
        <div>
          <span className="calling-eyebrow">CUSTOMER RELATIONSHIPS</span>
          <h1>Order follow-ups</h1>
          <p>
            Existing follow-ups and customers without an order for 10 days. Last
            order dates refresh with CISapp checks.
          </p>
        </div>
      </div>
      {profile.role === "Admin" && (
        <div className="calling-tabs">
          <button
            className={!removed ? "selected" : "secondary"}
            onClick={() => {
              setRemoved(false);
              setHistory([undefined]);
            }}
          >
            Active follow-ups
          </button>
          <button
            className={removed ? "selected" : "secondary"}
            onClick={() => {
              setRemoved(true);
              setHistory([undefined]);
            }}
          >
            Removed
          </button>
        </div>
      )}
      {error && (
        <p className="calling-error" role="alert">
          {error}
        </p>
      )}
      {loading ? (
        <p className="calling-empty">Loading follow-ups…</p>
      ) : !rows.length ? (
        <div className="calling-empty">
          <CheckCircle2 size={30} />
          <h2>
            {removed
              ? "No removed follow-ups"
              : "No order follow-ups on this page"}
          </h2>
        </div>
      ) : (
        <div className="calling-list" style={{ marginTop: 18 }}>
          {rows.map((row) => {
            const days = paymentAge(row.lastOrderDate, day),
              phone = row.phone.replace(/[^+0-9]/g, "");
            return (
              <article className="calling-card" key={row.id}>
                <div className="calling-card-head">
                  <div>
                    <h2>{row.name}</h2>
                    <p>
                      <MapPin size={14} aria-hidden="true" />{" "}
                      {row.area || "Area not recorded"} ·{" "}
                      {BRANCH_LABEL[row.branchId]}
                    </p>
                  </div>
                  <span className="calling-status call">
                    {removed ? "Removed" : "Follow up"}
                  </span>
                </div>
                <div className="calling-facts">
                  <div>
                    <span>LAST ORDER</span>
                    <strong>
                      {days === null ? "No order recorded" : days + " days ago"}
                    </strong>
                    <small>
                      {row.lastOrderDate
                        ? formatDate(row.lastOrderDate)
                        : "Checked in CISapp"}
                    </small>
                  </div>
                  {row.dueDate && (
                    <div>
                      <span>FOLLOW-UP DATE</span>
                      <strong>{formatDate(row.dueDate)}</strong>
                    </div>
                  )}
                </div>
                {row.notes && <p className="calling-note">{row.notes}</p>}
                <div className="calling-actions">
                  {phone.length >= 7 ? (
                    <a
                      className="calling-dial"
                      aria-label={"Call " + row.name}
                      href={"tel:" + phone}
                    >
                      <span className="calling-phone-icon">
                        <Phone size={20} />
                      </span>
                      <span>{row.phone}</span>
                    </a>
                  ) : (
                    <span className="calling-no-phone">Phone not recorded</span>
                  )}
                  <button
                    className="secondary"
                    onClick={() => setSelected(row)}
                  >
                    {removed ? "Restore follow-up" : "Remove from follow-ups"}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
      <div className="calling-pagination">
        <span>
          Page {history.length} · {rows.length} follow-ups loaded
        </span>
        <div>
          <button
            className="secondary"
            disabled={history.length === 1 || loading}
            onClick={() => setHistory((h) => h.slice(0, -1))}
          >
            Previous
          </button>
          <button
            className="secondary"
            disabled={!more || loading}
            onClick={() => setHistory((h) => [...h, last])}
          >
            Next
          </button>
        </div>
      </div>
      {selected && (
        <CallingDialog
          titleId="remove-follow-title"
          onClose={() => setSelected(undefined)}
          busy={busy}
        >
          <h2 id="remove-follow-title">
            {removed ? "Restore this follow-up?" : "Remove this follow-up?"}
          </h2>
          <p>{selected.name}</p>
          <p>
            {removed
              ? "This customer can appear again when an order follow-up is due."
              : "The customer will stay removed after synchronization. Their CISapp customer and any unpaid collection balance remain unchanged."}
          </p>
          <div className="calling-dialog-actions">
            <button
              className="secondary"
              disabled={busy}
              onClick={() => setSelected(undefined)}
            >
              Cancel
            </button>
            <button disabled={busy} onClick={() => void confirm()}>
              {busy ? "Saving…" : removed ? "Restore" : "Remove follow-up"}
            </button>
          </div>
        </CallingDialog>
      )}
    </main>
  );
}
