import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { Download } from "lucide-react";
import { CallingDialog } from "./ui";
type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};
const Context = createContext({ installed: false, install: async () => {} });
const INSTALLED_KEY = "followup-installed";
function knownInstalled() {
  if (
    matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
    return true;
  try {
    return localStorage.getItem(INSTALLED_KEY) === "true";
  } catch {
    return false;
  }
}
export function InstallAppProvider({ children }: { children: ReactNode }) {
  const [event, setEvent] = useState<InstallEvent | null>(null),
    [installed, setInstalled] = useState(knownInstalled),
    [help, setHelp] = useState(false),
    [message, setMessage] = useState("");
  useEffect(() => {
    const media = matchMedia("(display-mode: standalone)");
    const remember = () => {
      try {
        localStorage.setItem(INSTALLED_KEY, "true");
      } catch {}
    };
    const check = () => {
      if (
        media.matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true
      )
        remember();
      setInstalled(knownInstalled());
    };
    const ready = (e: Event) => {
      e.preventDefault();
      // A new install prompt also handles an app that has been uninstalled.
      try {
        localStorage.removeItem(INSTALLED_KEY);
      } catch {}
      setInstalled(false);
      setEvent(e as InstallEvent);
    };
    const done = () => {
      remember();
      setInstalled(true);
      setEvent(null);
      setHelp(false);
    };
    check();
    media.addEventListener("change", check);
    window.addEventListener("beforeinstallprompt", ready);
    window.addEventListener("appinstalled", done);
    return () => {
      media.removeEventListener("change", check);
      window.removeEventListener("beforeinstallprompt", ready);
      window.removeEventListener("appinstalled", done);
    };
  }, []);
  async function install() {
    setMessage("");
    if (!event) {
      setHelp(true);
      return;
    }
    try {
      await event.prompt();
      const choice = await event.userChoice;
      setEvent(null);
      if (choice.outcome === "dismissed") {
        setMessage(
          "Installation was cancelled. You can install later from your browser menu.",
        );
        setHelp(true);
      }
    } catch {
      setMessage(
        "The browser could not open installation. Use the steps below.",
      );
      setHelp(true);
      setEvent(null);
    }
  }
  return (
    <Context.Provider value={{ installed, install }}>
      {children}
      {help && (
        <CallingDialog titleId="install-title" onClose={() => setHelp(false)}>
          <h2 id="install-title">Install FollowUp</h2>
          {message && <p role="status">{message}</p>}

          <ol className="calling-install-steps">
            <li>
              <strong>Android · Chrome or Edge</strong>
              <span>
                Open the browser menu, then choose Install app or Add to Home
                screen.
              </span>
            </li>
            <li>
              <strong>iPhone · Safari</strong>
              <span>
                Open this link in Safari, tap Share, then Add to Home Screen.
              </span>
            </li>
          </ol>

          <div className="calling-dialog-actions">
            <button onClick={() => setHelp(false)}>Done</button>
          </div>
        </CallingDialog>
      )}
    </Context.Provider>
  );
}
export function InstallAppControl() {
  const { installed, install } = useContext(Context);
  if (installed) return null;
  return (
    <button
      type="button"
      className="secondary calling-install"
      onClick={() => void install()}
    >
      <Download size={19} /> Install app
    </button>
  );
}
