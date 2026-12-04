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
  PhoneMissed,
  Trash2,
  Save,
  RotateCcw,
  CalendarDays,
  Users,
  LogOut,
  CheckCircle2,
  Clock3,
  Menu,
  MapPin,
  NotebookPen,
} from "lucide-react";
import { useAuth } from "../hooks";
import { salesDb } from "../firebase";
import {
  listenCalls,
  saveCall,
  callingUsers,
  saveCallingUser,
  listenOrderFollowUps,
  removeOrderFollowUp,
  markOrderUnreachable,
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
    maximumFractionDigits: 0,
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
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      await login(email, password);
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
      <h1>Sign in</h1>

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
  const [meta, setMeta] = useState<Record<string, any>>({});
  const [error, setError] = useState("");
  useEffect(
    () =>
      onSnapshot(
        doc(salesDb, "callingSyncState", "current"),
        (s) => setMeta(s.data() || {}),
        (e) => setError(e.message),
      ),
    [],
  );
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
                ? "Updated " +
                  new Date(meta.lastReadTime).toLocaleString("en-IN", {
                    timeZone: "Asia/Kolkata",
                    day: "2-digit",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  })
                : "No update yet"}
            </strong>
            <small>Daily · 12 PM IST</small>
          </span>
        </div>
      </div>
      {meta.status === "RUNNING" && (
        <p role="status" className="calling-notice">
          Updating…
        </p>
      )}
      {(error || meta.status === "FAILED") && (
        <p role="alert" className="calling-error">
          {error || meta.error || "Update failed"}
        </p>
      )}
      <nav className="calling-main-nav" aria-label="Main navigation">
        <button
          aria-current={
            page === "calls" && callTab === "pending" ? "page" : undefined
          }
          className={
            page === "calls" && callTab === "pending"
              ? "selected"
              : "secondary"
          }
          onClick={() => navigate("calls", "pending")}
        >
          <Phone size={21} />
          <span>Call now</span>
        </button>
        <button aria-current={page === "calls" && callTab === "again" ? "page" : undefined} className={page === "calls" && callTab === "again" ? "selected" : "secondary"} onClick={() => navigate("calls", "again")}>
          <PhoneMissed size={21} /><span>Call again</span>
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
          <span>Promised</span>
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
              Call now
            </button>
            <button className="secondary" onClick={() => navigate("calls", "again")}><PhoneMissed size={20} />Call again</button>
            <button
              className="secondary"
              onClick={() => navigate("calls", "promised")}
            >
              <CalendarDays size={20} />
              Promised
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
        <><CallList
          key={callTab + branch}
          profile={profile}
          tab={callTab}
          queueDay={
            meta.fullCheckDay ||
            (meta.lastReadTime
              ? indiaDate(new Date(meta.lastReadTime))
              : indiaDate())
          }
          branch={branch}
          setBranch={setBranch}
        />{callTab === "again" && <OrderFollowUps key={`order-retries-${branch}`} profile={profile} retryOnly branch={branch} />}</>
      ) : page === "followups" ? (
        <OrderFollowUps profile={profile} />
      ) : (
        <People />
      )}
    </div>
  );
}
function CallList({
  profile,
  tab,
  queueDay,
  branch,
  setBranch,
}: {
  profile: Profile;
  tab: CallTab;
  queueDay: string;
  branch: string;
  setBranch: (branch: string) => void;
}) {
  const [day, setDay] = useState(indiaDate());
  const [rows, setRows] = useState<CallingCustomer[]>([]),
    [last, setLast] = useState<QueryDocumentSnapshot>(),
    [more, setMore] = useState(false),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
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
        queueDay,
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
  }, [scope, tab, cursor, queueDay, branch]);
  return (
    <main>
      <div className="calling-page-heading">
        <div>
          <span className="calling-eyebrow">COLLECTIONS</span>
          <h1>{tab === "pending" ? "Call now" : tab === "again" ? "Call again" : "Promised"}</h1>
        </div>
      </div>
      <CallSummary
        rows={rows}
        day={day}
        loading={loading}
        page={history.length}
      />
      <div className="calling-toolbar">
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
      ) : !rows.length ? (
        <div className="calling-empty">
          <CheckCircle2 size={32} />
          <h2>No customers</h2>
        </div>
      ) : (
        <div className="calling-list">
          {rows.map((row) => {
            const state = callState(row, day),
              age = paymentAge(row.lastPaymentDate, day),
              dueAge = paymentAge(row.oldestDueDate ?? null, day);
            const phone = row.phone.replace(/[^+0-9]/g, "");
            return (
              <article
                className={
                  "calling-card" + (row.critical ? " calling-critical" : "")
                }
                key={row.id}
              >
                <div className="calling-card-head">
                  <div>
                    <div className="calling-name-area">
                      <h2>{row.name}</h2>
                      <span>{row.area || ""}</span>
                    </div>
                    <p>
                      <MapPin size={14} aria-hidden="true" />{" "}
                      {BRANCH_LABEL[row.branchId]}
                    </p>
                  </div>
                  <span className={"calling-status " + (tab === "again" ? "unreachable" : state.toLowerCase())}>
                    {row.critical
                      ? "CRITICAL"
                      : tab === "again" ? "Unreachable" : state === "PROMISED"
                        ? "Promised"
                        : "Call"}
                  </span>
                </div>
                <div className="calling-facts">
                  <div>
                    <span>OVERDUE AMOUNT</span>
                    <strong>{money(row.overdueAmount)}</strong>
                    <small>Total pending <b className="calling-pending-amount">{money(row.totalPending)}</b></small>
                  </div>
                  <div>
                    <span>LAST PAYMENT</span>
                    <strong>
                      {age === null ? "NO RECORD" : age + " days ago"}
                    </strong>
                    {row.lastPaymentDate && (
                      <small>{formatDate(row.lastPaymentDate)}</small>
                    )}
                  </div>
                  <div>
                    <span>OLDEST DUE</span>
                    <strong
                      className={
                        dueAge !== null && dueAge > 3 ? "calling-due-red" : ""
                      }
                    >
                      {dueAge === null ? "NO RECORD" : dueAge + " days"}
                    </strong>
                    {row.oldestDueDate && (
                      <small>{formatDate(row.oldestDueDate)}</small>
                    )}
                  </div>
                </div>
                {row.promiseDate && row.promiseAmount > 0 && (
                  <p
                    className={
                      "calling-promise " + (state === "CALL" ? "due" : "")
                    }
                  >
                    <CalendarDays size={16} />
                    {row.followUpStatus !== "PROMISED"
                      ? "Last promise"
                      : row.critical
                        ? "Promise missed"
                        : state === "CALL"
                          ? "Promise due"
                          : "Promised until"}{" "}
                    {formatDate(row.promiseDate)} · {money(row.promiseAmount)}{" "}
                    promised
                  </p>
                )}
                {row.notes &&
                  !/^automatically (created|generated|planned)\b/i.test(
                    row.notes,
                  ) && <p className="calling-note">{row.notes}</p>}
                {row.lastContactName && (
                  <small className="calling-last-contact">
                    Last response by {row.lastContactName}
                  </small>
                )}
                {tab !== "promised" ? (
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
                      <span className="calling-no-phone">
                        Phone not recorded
                      </span>
                    )}
                    <button
                      className="secondary"
                      onClick={() => setEditing(row)}
                    >
                      <NotebookPen size={17} />
                      Log call
                    </button>
                  </div>
                ) : (
                  <div className="calling-actions">
                    <span>{row.phone}</span>
                  </div>
                )}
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
      {editing && tab !== "promised" && (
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
  const [status, setStatus] = useState<"PROMISED" | "UNREACHABLE">("PROMISED"),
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
        date,
        Number(amount),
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
      <form className="compact-call-form" onSubmit={submit}>
        {!customer.critical && (
          <>
            <label className="call-response">
              Response
              <select
                aria-label="Response"
                value={status}
                onChange={(e) => setStatus(e.target.value as typeof status)}
              >
                <option value="PROMISED">Promised payment</option>
                <option value="UNREACHABLE">Unreachable</option>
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
                  Promised amount
                  <input
                    aria-label="Promised amount"
                    type="number"
                    min="0.01"
                    step="0.01"
                    max={Math.max(
                      customer.totalPending,
                      customer.promiseAmount,
                    )}
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </label>
              </>
            )}
          </>
        )}
        <label className="call-notes">
          Notes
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
          <button disabled={busy}><Save size={16} />{busy ? "Saving..." : "Save"}</button>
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

function OrderFollowUps({ profile, retryOnly = false, branch = "all" }: { profile: Profile; retryOnly?: boolean; branch?: string }) {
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
        retryOnly,
        branch,
      );
    } catch (e) {
      setError((e as Error).message);
      setLoading(false);
    }
  }, [profile.uid, removed, cursor, retryOnly, branch]);
  async function confirm(unreachable = false) {
    if (!selected) return;
    setBusy(true);
    try {
      if (unreachable) await markOrderUnreachable(selected.id);
      else await removeOrderFollowUp(selected.id, removed);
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
          <h1>{retryOnly ? "Order calls to retry" : "Order follow-ups"}</h1>
        </div>
      </div>
      {profile.role === "Admin" && !retryOnly && (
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
                    {removed ? "Removed" : retryOnly ? "Unreachable" : "Follow up"}
                  </span>
                </div>
                <div className="calling-facts">
                  <div>
                    <span>LAST ORDER</span>
                    <strong>
                      {days === null ? "No order recorded" : days + " days ago"}
                    </strong>
                    {row.lastOrderDate && (
                      <small>{formatDate(row.lastOrderDate)}</small>
                    )}
                  </div>
                  {row.dueDate && (
                    <div>
                      <span>FOLLOW-UP DATE</span>
                      <strong>{formatDate(row.dueDate)}</strong>
                    </div>
                  )}
                </div>
                {row.notes &&
                  !/^automatically (created|generated|planned)\b/i.test(
                    row.notes.trim(),
                  ) && <p className="calling-note">{row.notes}</p>}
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
                    {removed ? <RotateCcw size={17} /> : <NotebookPen size={17} />}{removed ? "Restore" : "Log call"}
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
            {removed ? "Restore follow-up" : "Log call"}
          </h2>
          <p>{selected.name}</p>

          <div className="calling-dialog-actions">
            <button
              className="secondary"
              disabled={busy}
              onClick={() => setSelected(undefined)}
            >
              Cancel
            </button>
            {!removed && <button className="secondary" disabled={busy} onClick={() => void confirm(true)}><PhoneMissed size={17} />Unreachable</button>}
            <button disabled={busy} onClick={() => void confirm()}>
              {removed ? <RotateCcw size={17} /> : <Trash2 size={17} />}{busy ? "Saving..." : removed ? "Restore" : "Remove from follow-up"}
            </button>
          </div>
        </CallingDialog>
      )}
    </main>
  );
}
