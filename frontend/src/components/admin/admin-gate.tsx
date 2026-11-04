import { Link } from "@tanstack/react-router";
import { KeyRound, LogOut } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { adminLogin, adminLoginGoogle, adminLogout, usingDevPasscode } from "@/lib/admin-auth";
import { firebaseConfigured } from "@/lib/firebase-auth";
import { apiEnabled } from "@/lib/api";

/** Exactly what an unknown URL looks like, so /admin gives nothing away to a normal visitor. */
export function PlainNotFound() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

export function StaffLogin({ onDone }: { onDone: () => void }) {
  const [pass, setPass] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  if (apiEnabled && firebaseConfigured)
    return (
      <div className="mx-auto grid max-w-sm gap-4 px-4 py-16">
        <div className="text-center">
          <KeyRound className="mx-auto mb-2" />
          <h1 className="text-xl font-semibold">Team sign-in</h1>
          <p className="text-sm text-muted-foreground">
            Use the Google account the owner added to the staff list.
          </p>
        </div>
        {msg && (
          <p className="form-error" role="alert">
            {msg}
          </p>
        )}
        <Button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const r = await adminLoginGoogle();
            setBusy(false);
            if (r.ok) onDone();
            else setMsg(r.message);
          }}
        >
          {busy ? "Checking…" : "Continue with Google"}
        </Button>
      </div>
    );
  return (
    <div className="mx-auto grid max-w-sm gap-4 px-4 py-16">
      <div className="text-center">
        <KeyRound className="mx-auto mb-2" />
        <h1 className="text-xl font-semibold">Team sign-in</h1>
        <p className="text-sm text-muted-foreground">For SaaraKaam staff only.</p>
      </div>
      <form
        className="grid gap-3"
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const r = await adminLogin(pass);
          setBusy(false);
          setPass("");
          if (r.ok) onDone();
          else setMsg(r.message);
        }}
      >
        <label className="grid gap-1 text-sm font-medium">
          Passcode
          <Input
            type="password"
            autoComplete="off"
            value={pass}
            onChange={(e) => setPass(e.target.value)}
            aria-invalid={Boolean(msg)}
          />
        </label>
        {msg && (
          <p className="form-error" role="alert">
            {msg}
          </p>
        )}
        <Button type="submit" disabled={busy}>
          {busy ? "Checking…" : "Sign in"}
        </Button>
      </form>
      {usingDevPasscode && !apiEnabled && import.meta.env.DEV && (
        <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-900">
          Development passcode in use: <code>sabkaam-admin</code>. Set VITE_ADMIN_PASSCODE_SHA256
          before going live.
        </p>
      )}
    </div>
  );
}

export function SignOutButton() {
  return (
    <Button variant="outline" size="sm" onClick={adminLogout}>
      <LogOut size={14} /> Sign out
    </Button>
  );
}
