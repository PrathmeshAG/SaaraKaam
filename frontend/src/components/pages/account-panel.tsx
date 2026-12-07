// Settings, server mode: phone alerts, SMS/WhatsApp opt-in, download my data, delete my account, legal links.
import { Link, useNavigate } from "@tanstack/react-router";
import { BellRing, ChevronRight, Download, FileText, MessageSquare, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ApiError, api, getToken } from "@/lib/api";
import { enablePush } from "@/lib/push";
import { useDemoState } from "@/lib/demo-state";
import { ConfirmDialog } from "./shared";

type Check = {
  blockers: string[];
  warnings: string[];
  requiresConfirmation: boolean;
  pendingDeletion: boolean;
  deletedAt: string;
  purgeAt: string;
  canRequest: boolean;
  needsReview: boolean;
  pending: boolean;
  rejectedNote: string;
};
type Cfg = {
  push: { publicKey: string };
  channels: { sms: boolean; whatsapp: boolean; push: boolean };
};

export function AccountPanel() {
  const { state } = useDemoState();
  const navigate = useNavigate();
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [check, setCheck] = useState<Check | null>(null);
  const [dialog, setDialog] = useState(false);
  const [sms, setSms] = useState(false);
  const [wa, setWa] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pendingDeletion, setPendingDeletion] = useState(false);

  useEffect(() => {
    if (!state.serverLive) return;
    void api<Cfg>("/config")
      .then(setCfg)
      .catch(() => undefined);
    void api<Check>("/me/delete-check")
      .then((value) => { setCheck(value); setPendingDeletion(value.pendingDeletion); })
      .catch(() => undefined);
    void api<{ deletionStatus: string | null }>("/me")
      .then((value) => setPendingDeletion(value.deletionStatus === "pending deletion"))
      .catch(() => undefined);
  }, [state.serverLive]);
  if (!state.serverLive) return null;

  const download = async () => {
    try {
      const res = await fetch(
        `${(import.meta.env["VITE_API_URL"] as string).replace(/\/$/, "")}/me/export`,
        { headers: { authorization: `Bearer ${getToken()}` } },
      );
      if (!res.ok) throw new Error();
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = "my-saarakaam-data.json";
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Your data is downloaded");
    } catch {
      toast.error("Could not download your data. Try again.");
    }
  };
  const saveChannels = async (nextSms: boolean, nextWa: boolean) => {
    setSms(nextSms);
    setWa(nextWa);
    try {
      await api("/me/channels", { method: "PUT", body: { sms: nextSms, whatsapp: nextWa } });
      toast.success("Saved");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Could not save");
    }
  };
  const restore = async () => {
    setBusy(true);
    try {
      await api("/me/restore", { body: {} });
      setPendingDeletion(false);
      toast.success("Your account has been restored.");
      void navigate({ to: "/" });
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Could not restore your account.");
    } finally { setBusy(false); }
  };
  const remove = async () => {
    setBusy(true);
    try {
      const r = await api<{ deleted: boolean; pending?: boolean }>("/me/delete", {
        body: { confirm: "DELETE", acknowledgeLoss: Boolean(check?.warnings?.length) },
      });
      if (r.deleted) {
        setPendingDeletion(true);
        toast.success("Your account is now pending deletion. You can restore it within 60 days.");
      } else {
        toast.success(
          "Request sent. Staff will check your profile and reply within 2 working days.",
        );
        setCheck((c) => (c ? { ...c, pending: true } : c));
      }
      setDialog(false);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Could not delete");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="settings-list" style={{ marginTop: 18 }}>
      <button
        type="button"
        onClick={async () => {
          const r = await enablePush(cfg?.push.publicKey ?? "", (subscription) =>
            api("/me/push", { body: { subscription } }),
          );
          (r.ok ? toast.success : toast.error)(r.message);
        }}
      >
        <span className="settings-icon">
          <BellRing size={18} />
        </span>
        <span>
          <strong>Phone alerts</strong>
          <small>Free alerts on this device, even when the app is closed</small>
        </span>
        <ChevronRight size={18} />
      </button>
      {(cfg?.channels.sms || cfg?.channels.whatsapp) && (
        <section>
          <span className="settings-icon">
            <MessageSquare size={18} />
          </span>
          <span style={{ flex: 1 }}>
            <strong>SMS and WhatsApp updates</strong>
            <small>
              Only for booking steps (accepted, worker left, code, done). Needs your mobile number
              in Profile.
            </small>
            {cfg.channels.sms && (
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={sms}
                  onChange={(e) => void saveChannels(e.target.checked, wa)}
                />{" "}
                SMS
              </label>
            )}
            {cfg.channels.whatsapp && (
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={wa}
                  onChange={(e) => void saveChannels(sms, e.target.checked)}
                />{" "}
                WhatsApp
              </label>
            )}
          </span>
        </section>
      )}
      <Link to="/legal/$slug" params={{ slug: "terms" }}>
        <span className="settings-icon">
          <FileText size={18} />
        </span>
        <span>
          <strong>Terms, privacy and refunds</strong>
          <small>What you agree to and your rights</small>
        </span>
        <ChevronRight size={18} />
      </Link>
      <button type="button" onClick={() => void download()}>
        <span className="settings-icon">
          <Download size={18} />
        </span>
        <span>
          <strong>Download my data</strong>
          <small>Your profile, bookings and payments as one file</small>
        </span>
        <ChevronRight size={18} />
      </button>
      {pendingDeletion ? (
        <section role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm">
          <strong>Account pending deletion</strong>
          <p>Your account is hidden and access is paused. Sign in and choose Restore to reactivate it before the 60-day window ends.</p>
          <button type="button" onClick={() => void restore()} disabled={busy}> {busy ? "Please wait…" : "Restore account"} </button>
        </section>
      ) : <button type="button" onClick={() => setDialog(true)} disabled={check?.pending}>
        <span className="settings-icon">
          <Trash2 size={18} />
        </span>
        <span>
          <strong>{check?.pending ? "Deletion request is with staff" : "Delete my account"}</strong>
          <small>
            {check?.rejectedNote
              ? `Last request: ${check.rejectedNote}`
              : "Possible once no booking or payment is open"}
          </small>
        </span>
        <ChevronRight size={18} />
      </button>}
      <ConfirmDialog
        open={dialog}
        onOpenChange={(o) => !o && setDialog(false)}
        title="Delete your account?"
        description={
          check && check.blockers.length
            ? `Not yet. ${check.blockers.join(" ")}`
            : check?.warnings?.length
              ? `${check.warnings.join(" ")} Confirming means you accept that these remaining benefits will be lost without a refund. Your data will not be deleted now; your account stays restorable for 60 days.`
            : check?.needsReview
              ? "Staff will check your worker profile for open work or complaints first. Until then you will not get new bookings. This cannot be undone once approved."
              : "Your account will be hidden immediately and can be restored for 60 days. No profile, message, booking or payment data is deleted during this period."
        }
        confirmLabel={busy ? "Please wait…" : check && !check.canRequest ? "OK" : "Start 60-day deletion"}
        destructive
        onConfirm={() => {
          if (check && !check.canRequest) return setDialog(false);
          void remove();
        }}
      />
    </div>
  );
}
