import { assertLoginInput } from "./inputSecurity";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  type ReactNode,
} from "react";
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import {
  doc as firestoreDoc,
  onSnapshot as onDocumentSnapshot,
} from "firebase/firestore";
import { salesAuth, salesDb } from "./firebase";
import {
  readOne,
  page,
  clearCache,
  type Row,
  type Filter,
} from "./services/sales";
import type { Profile } from "../shared/schema";
import { withLoginRateLimit } from "./utils/loginRateLimit";
const AuthContext = createContext<{
  profile: Profile | null;
  loading: boolean;
  error: string;
  login: (e: string, p: string, mode?: "Staff" | "Admin") => Promise<void>;
  logout: () => Promise<void>;
}>({
  profile: null,
  loading: true,
  error: "",
  login: async () => {},
  logout: async () => {},
});
export const useAuth = () => useContext(AuthContext);
export function AuthProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let stopProfile: (() => void) | undefined;
    let expiryTimer: ReturnType<typeof setTimeout> | undefined;
    let epoch = 0;
    const stopAuth = onAuthStateChanged(salesAuth, async (user) => {
      const current = ++epoch;
      clearTimeout(expiryTimer);
      stopProfile?.();
      clearCache();
      setProfile(null);
      setLoading(true);
      setError("");
      if (!user) {
        setLoading(false);
        return;
      }
      let cisAdminSession = false;
      try {
        const { claims } = await user.getIdTokenResult();
        cisAdminSession =
          typeof claims.cisappAdminUid === "string" && !!claims.cisappAdminUid;
        if (current !== epoch) return;
        if (claims.cisappAdminUid) {
          const until = Number(claims.cisappAdminUntil);
          if (!Number.isFinite(until) || until <= Date.now()) {
            await signOut(salesAuth);
            setError("Your Admin session expired. Sign in with CISapp again.");
            setLoading(false);
            return;
          }
          expiryTimer = setTimeout(() => {
            void signOut(salesAuth).then(() =>
              setError(
                "Your Admin session expired. Sign in with CISapp again.",
              ),
            );
          }, until - Date.now());
        }
      } catch {
        if (current === epoch) {
          setError("Unable to verify your sign-in. Please sign in again.");
          setLoading(false);
        }
        return;
      }
      stopProfile = onDocumentSnapshot(
        firestoreDoc(salesDb, "users", user.uid),
        (snapshot) => {
          const p = snapshot.data();
          if (!p?.active || !["Admin", "Manager", "Staff"].includes(p.role)) {
            clearCache();
            setProfile(null);
            setError("Your Salesapp access is not enabled. Ask your Admin.");
          } else {
            clearCache();
            setProfile({ ...p, uid: user.uid } as Profile);
            setError("");
          }
          setLoading(false);
        },
        (e) => {
          clearCache();
          setProfile(null);
          setError(e.message);
          setLoading(false);
        },
      );
    });
    return () => {
      epoch++;
      clearTimeout(expiryTimer);
      stopProfile?.();
      stopAuth();
    };
  }, []);
  return (
    <AuthContext.Provider
      value={{
        profile,
        loading,
        error,
        login: async (e, p, mode = "Staff") => {
          assertLoginInput(e, p);
          setError("");
          const normalizedEmail = e.trim().toLowerCase();
          await withLoginRateLimit(mode + ":" + normalizedEmail, async () => {
            await signInWithEmailAndPassword(salesAuth, normalizedEmail, p);
          });
        },
        logout: async () => {
          clearCache();
          setProfile(null);
          await signOut(salesAuth);
        },
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
export function useRows(
  name: string,
  filters: Filter[] = [],
  sort?: [string, "asc" | "desc"],
  enabled = true,
) {
  const { profile } = useAuth();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [cursor, setCursor] = useState<any>();
  const [hasMore, setMore] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const changed = () => setRevision((r) => r + 1);
    window.addEventListener("salesapp:records-changed", changed);
    return () =>
      window.removeEventListener("salesapp:records-changed", changed);
  }, []);
  const key = JSON.stringify([name, filters, sort, profile?.uid, revision]);
  useEffect(() => {
    let active = true;
    setRows([]);
    setLoading(true);
    setError("");
    if (!profile || !enabled) {
      setLoading(false);
      return;
    }
    page(name, profile, filters, undefined, sort)
      .then((r) => {
        if (active) {
          setRows(r.rows);
          setCursor(r.cursor);
          setMore(r.hasMore);
        }
      })
      .catch((e) => active && setError(e.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [key, enabled]);
  const loadMore = async () => {
    if (!profile || loading || !hasMore) return;
    setLoading(true);
    try {
      const r = await page(name, profile, filters, cursor, sort);
      setRows((old) => [
        ...old,
        ...r.rows.filter((x: Row) => !old.some((v) => v.id === x.id)),
      ]);
      setCursor(r.cursor);
      setMore(r.hasMore);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };
  return {
    rows,
    loading,
    error,
    hasMore,
    loadMore,
    reload: () => {
      clearCache();
      setRevision((r) => r + 1);
    },
  };
}
export function useDocument(name: string, id: string, enabled = true) {
  const { profile } = useAuth();
  const [row, setRow] = useState<Row | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const changed = () => setRevision((r) => r + 1);
    window.addEventListener("salesapp:records-changed", changed);
    return () =>
      window.removeEventListener("salesapp:records-changed", changed);
  }, []);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setRow(null);
    setError("");
    if (!profile || !enabled) {
      setLoading(false);
      return () => {
        active = false;
      };
    }
    readOne(name, id)
      .then((r) => active && setRow(r))
      .catch((e) => active && setError(e.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [name, id, revision, profile?.uid, enabled]);
  return { row, loading, error, reload: () => setRevision((x) => x + 1) };
}
export function useLiveDocument(name: string, id: string) {
  const { profile } = useAuth();
  const [row, setRow] = useState<Row | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!profile || !id) return;
    setLoading(true);
    setError("");
    return onDocumentSnapshot(
      firestoreDoc(salesDb, name, id),
      (snapshot) => {
        setRow(
          snapshot.exists()
            ? ({ ...snapshot.data(), id: snapshot.id } as Row)
            : null,
        );
        setLoading(false);
      },
      (nextError) => {
        setError(nextError.message);
        setLoading(false);
      },
    );
  }, [profile?.uid, name, id]);
  return { row, loading, error };
}
