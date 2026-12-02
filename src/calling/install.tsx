import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { Download, CheckCircle2 } from "lucide-react";
import { CallingDialog } from "./ui";
type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};
const Context = createContext({ installed: false, install: async () => {} });
export function InstallAppProvider({ children }: { children: ReactNode }) {
  const [event, setEvent] = useState<InstallEvent | null>(null),
    [installed, setInstalled] = useState(false),
    [help, setHelp] = useState(false),
    [message, setMessage] = useState("");
  useEffect(() => {
    const media = matchMedia("(display-mode: standalone)");
    const check = () =>
      setInstalled(
        media.matches ||
          (navigator as Navigator & { standalone?: boolean }).standalone ===
            true,
      );
    const ready = (e: Event) => {
      e.preventDefault();
      setEvent(e as InstallEvent);
    };
    const done = () => {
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
          <p>
            Add Salesapp to your home screen to open FollowUp like a mobile app.
          </p>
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
          <p>
            Already installed? Open it from your home screen. An internet
            connection is needed for sign-in and current customer data.
          </p>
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
  return (
    <button
      type="button"
      className="secondary calling-install"
      onClick={() => void install()}
      disabled={installed}
    >
      {installed ? <CheckCircle2 size={19} /> : <Download size={19} />}{" "}
      {installed ? "App installed" : "Install app"}
    </button>
  );
}
