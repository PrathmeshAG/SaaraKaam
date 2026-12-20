import { apiEnabled } from "@/lib/api";
import { useNavigate } from "@tanstack/react-router";
import {
  ArrowLeft,
  Bell,
  ChevronRight,
  CircleHelp,
  Download,
  FileText,
  Languages,
  Lock,
  RotateCcw,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Undo2,
  UserRound,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { DemoNotice, PageFrame } from "@/components/sabkaam-shell";
import { useDemoState } from "@/lib/demo-state";
import { GTRANSLATE_ENABLED, useGTranslateStatus } from "@/lib/gtranslate";
import { Link } from "@tanstack/react-router";
import { InstallButton } from "./install-button";
import { useAccountSections } from "./account-panel";
import { ConfirmDialog } from "./shared";

const POLICY_LINKS = [
  { slug: "terms", label: "Terms & Conditions", Icon: FileText },
  { slug: "privacy", label: "Privacy Policy", Icon: Lock },
  { slug: "refund", label: "Refund & Cancellation", Icon: Undo2 },
  { slug: "disclaimer", label: "Disclaimer", Icon: ShieldAlert },
  { slug: "rules", label: "Platform Rules", Icon: ShieldCheck },
  { slug: "grievance", label: "Grievance Redressal", Icon: Scale },
] as const;

function Toggle({
  on,
  label,
  onChange,
}: {
  on: boolean;
  label: string;
  onChange: (value: boolean) => void;
}) {
  return (
    <button
      className={`toggle-switch ${on ? "on" : ""}`}
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
    >
      <span />
    </button>
  );
}

export function SettingsPage() {
  const { state, dispatch, resetDemo } = useDemoState();
  const navigate = useNavigate();
  const [dialog, setDialog] = useState<"signout" | "reset" | null>(null);
  const { language, notificationsOn, profileVisible } = state.settings;
  const { failed: gtranslateFailed } = useGTranslateStatus();
  const account = useAccountSections();
  const notificationsDenied = typeof window !== "undefined" && "Notification" in window && Notification.permission === "denied";

  const exportData = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "sabkaam-demo-data.json";
    link.click();
    URL.revokeObjectURL(url);
    toast.success("Demo data downloaded");
  };

  return (
    <PageFrame
      eyebrow="Make it yours"
      title="Settings"
      description="Choose how SaaraKaam works for you."
    >
      <DemoNotice live={null}>
        These settings only affect the local prototype. Language switches the menus and home screen;
        other pages stay in English.
      </DemoNotice>
      <div className="settings-stack">
        <h2 className="settings-group-title">Preferences</h2>
        <div className="settings-list">
        <section>
          <span className="settings-icon">
            <Languages size={18} />
          </span>
          <span>
            <strong>Language</strong>
            <small>Choose your preferred language</small>
          </span>
          {GTRANSLATE_ENABLED ? (
            <div className="gtranslate-settings-control">
              <div
                aria-label="Choose a language"
                className="settings-select saara-gtranslate-wrapper notranslate"
                translate="no"
              />
              {gtranslateFailed && (
                <small role="status">Translation could not load. The app will continue in English.</small>
              )}
            </div>
          ) : (
            <select
              aria-label="Choose a language"
              className="settings-select"
              value={language}
              onChange={(event) => {
                dispatch({
                  type: "updateSettings",
                  patch: { language: event.target.value as "English" | "हिन्दी" | "मराठी" },
                });
                toast.success(
                  event.target.value === "हिन्दी"
                    ? "भाषा हिन्दी में बदली गई"
                    : event.target.value === "मराठी"
                      ? "भाषा मराठी केली"
                      : "Language set to English",
                );
              }}
            >
              <option>English</option>
              <option>हिन्दी</option>
              <option>मराठी</option>
            </select>
          )}
        </section>
        <section>
          <span className="settings-icon">
            <Bell size={18} />
          </span>
          <span>
            <strong>Notifications</strong>
            <small>Helpful updates about local work and bookings</small>
            {notificationsDenied && <small className="settings-notification-hint">Notifications are blocked by your browser. Allow them in this site's browser settings.</small>}
          </span>
          <Toggle
            on={notificationsOn}
            label="Notifications"
            onChange={(value) =>
              dispatch({ type: "updateSettings", patch: { notificationsOn: value } })
            }
          />
        </section>
        <section>
          <span className="settings-icon">
            <UserRound size={18} />
          </span>
          <span>
            <strong>Profile visibility</strong>
            <small>
              {apiEnabled
                ? "Let local businesses discover your profile"
                : "Let local businesses discover your demo profile"}
            </small>
          </span>
          <Toggle
            on={profileVisible}
            label="Profile visibility"
            onChange={(value) =>
              dispatch({ type: "updateSettings", patch: { profileVisible: value } })
            }
          />
        </section>
        </div>
        {account && (
          <>
            <h2 className="settings-group-title">Phone alerts</h2>
            <div className="settings-list">{account.alerts}</div>
          </>
        )}
        <h2 className="settings-group-title">App and help</h2>
        <div className="settings-list">
          <InstallButton />
        <Link to="/support">
          <span className="settings-icon">
            <CircleHelp size={18} />
          </span>
          <span>
            <strong>Help & support</strong>
            <small>Find answers or contact the SaaraKaam team</small>
          </span>
          <ChevronRight size={18} />
        </Link>
        </div>
        <h2 className="settings-group-title">Your account</h2>
        <div className="settings-list">
          {account?.data}
        {!apiEnabled && (
          <>
            <button type="button" onClick={exportData}>
              <span className="settings-icon">
                <Download size={18} />
              </span>
              <span>
                <strong>Download my demo data</strong>
                <small>Everything saved in this browser, as a JSON file</small>
              </span>
              <ChevronRight size={18} />
            </button>
            <button type="button" onClick={() => setDialog("reset")}>
              <span className="settings-icon">
                <RotateCcw size={18} />
              </span>
              <span>
                <strong>Reset demo data</strong>
                <small>Clear applications, bookings, posts and admin decisions</small>
              </span>
              <ChevronRight size={18} />
            </button>
          </>
        )}
        <button type="button" onClick={() => setDialog("signout")}>
          <span className="settings-icon">
            <ArrowLeft size={18} />
          </span>
          <span>
            <strong>{apiEnabled ? "Sign out" : "Sign out of demo"}</strong>
            <small>
              {state.signedIn
                ? apiEnabled
                  ? "Signs you out on this device"
                  : "Ends the demo session on this device"
                : "You are not signed in"}
            </small>
          </span>
          <ChevronRight size={18} />
        </button>
        </div>
      <h2 className="settings-group-title">Policies</h2>
      <div className="settings-list" aria-label="Policies">
        {POLICY_LINKS.map(({ slug, label, Icon }) => (
          <Link key={slug} to="/legal/$slug" params={{ slug }}>
            <span className="settings-icon">
              <Icon size={18} />
            </span>
            <span>
              <strong>{label}</strong>
            </span>
            <ChevronRight size={18} />
          </Link>
        ))}
      </div>
      </div>

      <ConfirmDialog
        open={dialog === "signout"}
        onOpenChange={(open) => !open && setDialog(null)}
        title={apiEnabled ? "Sign out?" : "End this demo session?"}
        description={
          apiEnabled
            ? "You can sign in again any time."
            : "Your local sample activity stays in this browser."
        }
        confirmLabel="Sign out"
        onConfirm={() => {
          dispatch({ type: "signOut" });
          toast(apiEnabled ? "Signed out" : "Signed out of the demo");
          navigate({ to: "/welcome" });
        }}
      />
      <ConfirmDialog
        open={dialog === "reset"}
        onOpenChange={(open) => !open && setDialog(null)}
        title="Reset all demo data?"
        description="This removes your applications, bookings, posts, messages and every admin decision, and restores the sample records."
        confirmLabel="Reset everything"
        destructive
        onConfirm={resetDemo}
      />
    </PageFrame>
  );
}
