import { Illustration } from "@/components/illustration";
import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import { ArrowRight, CheckCircle2, MapPin, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { NeighbourhoodScene } from "@/components/art";
import { BrandSymbol } from "@/components/brand";
import { DemoNotice, PageFrame } from "@/components/sabkaam-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDemoState } from "@/lib/demo-state";
import { api, apiEnabled, exchangeIdToken, setToken } from "@/lib/api";
import { safePostLoginPath } from "@/lib/entrypoint-access";
import {
  type AuthResult,
  authError,
  firebaseConfigured,
  sendReset,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
} from "@/lib/firebase-auth";

type Mode = "signin" | "signup" | "reset" | "verify";

export function WelcomePage() {
  const { signIn, businessFlowAccess } = useDemoState();
  const navigate = useNavigate();
  const router = useRouter();
  const next =
    typeof window === "undefined"
      ? undefined
      : new URLSearchParams(window.location.search).get("next");
  const [mode, setMode] = useState<Mode>("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("session") === "expired") {
      toast.error("Please log in again.");
    }
  }, []);

  const finish = (who: { email?: string; name?: string }, access = false) => {
    signIn(who);
    toast.success(apiEnabled ? "You are signed in" : "You’re in demo mode", {
      description: apiEnabled ? "Welcome to SaaraKaam." : "No account was created.",
    });
    const destination = safePostLoginPath(next, access);
    if (destination) router.history.push(destination);
    else navigate({ to: "/" });
  };
  const exchange = async (result: AuthResult) => {
    if (result.kind === "verify-email") {
      setEmail(result.email);
      setMode("verify");
      return;
    }
    const res = await exchangeIdToken(result.idToken);
    setToken(res.token);
    void api("/me/accept-terms", { body: {} }).catch(() => undefined);
    const access = await api<{ businessFlowAccess?: boolean }>("/sync?since=0")
      .then((snapshot) => snapshot.businessFlowAccess === true)
      .catch(() => false);
    finish({ email: res.user.email, name: res.user.name }, access);
  };
  const run = async (job: () => Promise<void>) => {
    setError("");
    setNote("");
    setBusy(true);
    try {
      await job();
    } catch (err) {
      setError(authError(err));
    } finally {
      setBusy(false);
    }
  };
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!validEmail) return setError("Enter a valid email address.");
    if (mode === "reset")
      return void run(async () => {
        await sendReset(email.trim());
        setNote("If this email has an account, a reset link is on its way.");
      });
    if (password.length < 6) return setError("Use a password with at least 6 characters.");
    if (mode === "signup" && name.trim().length < 2) return setError("Enter your name.");
    void run(async () =>
      exchange(
        mode === "signup"
          ? await signUpWithEmail(email.trim(), password, name.trim())
          : await signInWithEmail(email.trim(), password),
      ),
    );
  };

  return (
    <PageFrame title="Sign in" hideHeading>
      <section className="login-hero" aria-labelledby="login-hero-title">
        <span className="login-hero-badge">WELCOME TO SAARAKAAM</span>
        <h1 id="login-hero-title">
          Har Kaam Ke Liye, <span className="login-hero-highlight">
            Sahi Insaan
            <svg
              className="login-hero-swoosh"
              viewBox="0 0 160 18"
              preserveAspectRatio="none"
              aria-hidden="true"
              focusable="false"
            >
              <path d="M3 11 C 35 16, 88 1, 157 7" />
              <path className="login-hero-swoosh-detail" d="M18 14 C 58 17, 111 5, 145 8" />
            </svg>
          </span>.
        </h1>
        <p>
          {businessFlowAccess
            ? "Find work, hire people, and book trusted local services in one place."
            : "Book trusted local workmen and everyday services, all in one place."}
        </p>
      </section>
      <div className="welcome-layout">
        <div className="welcome-copy">
          <Illustration
            name="family-welcome"
            eager
            className="mx-auto max-h-[420px] w-full max-w-sm"
          />
          <p>Good people, good work, right around the corner.</p>
          <div className="welcome-tags">
            <span>
              <MapPin size={13} /> Local first
            </span>
            <span>
              <ShieldCheck size={13} /> Clear and simple
            </span>
          </div>
        </div>
        <div className="welcome-auth">
          {!apiEnabled ? (
            <>
              <DemoNotice>Demo sign-in only. No account is created.</DemoNotice>
              <h2>Welcome to SaaraKaam</h2>
              <p>{businessFlowAccess ? "Start exploring local work and services." : "Start exploring local services."}</p>
              <Button className="w-full" type="button" onClick={() => finish({})}>
                Continue in demo mode <ArrowRight size={15} />
              </Button>
              <Button variant="outline" className="w-full" asChild>
                <Link to="/">Explore without signing in</Link>
              </Button>
            </>
          ) : firebaseConfigured ? (
            <>
              <div className="login-brand">
                <BrandSymbol size={52} />
                <strong>SaaraKaam</strong>
              </div>
              <h2>Welcome back</h2>
              <p>{businessFlowAccess ? "Sign in to book workers, post tasks and apply for jobs." : "Sign in to book workers and manage your bookings."}</p>
              <button
                type="button"
                className="google-btn"
                disabled={busy}
                aria-busy={busy}
                onClick={() => run(async () => exchange(await signInWithGoogle()))}
              >
                {busy ? <span className="spinner" aria-hidden /> : <GoogleIcon />}
                <span>{busy ? "Signing you in…" : "Continue with Google"}</span>
              </button>
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
              <ul className="login-perks">
                <li>
                  <CheckCircle2 size={15} /> No password, no OTP required
                </li>
                <li>
                  <CheckCircle2 size={15} /> Verified local workmen near you
                </li>
                <li>
                  <CheckCircle2 size={15} /> Payments kept safe until work is done
                </li>
              </ul>
              <Button variant="ghost" className="w-full" asChild>
                <Link to="/">
                  Just looking? Browse without signing in <ArrowRight size={15} />
                </Link>
              </Button>
            </>
          ) : mode === "verify" ? (
            <>
              <h2>Check your email</h2>
              <p>
                We sent a link to <strong>{email}</strong>. Open it, then come back and sign in.
              </p>
              <Button className="w-full" type="button" onClick={() => setMode("signin")}>
                I verified, sign in <ArrowRight size={15} />
              </Button>
            </>
          ) : (
            <form onSubmit={submit} noValidate>
              {!firebaseConfigured && (
                <DemoNotice>
                  Test server: Firebase is not connected, so any password works.
                </DemoNotice>
              )}
              <h2>
                {mode === "signup"
                  ? "Create your account"
                  : mode === "reset"
                    ? "Reset your password"
                    : "Welcome to SaaraKaam"}
              </h2>
              {mode !== "reset" && firebaseConfigured && (
                <>
                  <Button
                    variant="outline"
                    className="w-full"
                    type="button"
                    disabled={busy}
                    onClick={() => run(async () => exchange(await signInWithGoogle()))}
                  >
                    Continue with Google
                  </Button>
                  <p className="text-center text-xs text-muted-foreground">or use your email</p>
                </>
              )}
              {mode === "signup" && (
                <>
                  <label className="field-label" htmlFor="auth-name">
                    Your name
                  </label>
                  <Input
                    id="auth-name"
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </>
              )}
              <label className="field-label" htmlFor="auth-email">
                Email
              </label>
              <Input
                id="auth-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError("");
                }}
                aria-invalid={Boolean(error)}
              />
              {mode !== "reset" && (
                <>
                  <label className="field-label" htmlFor="auth-password">
                    Password
                  </label>
                  <Input
                    id="auth-password"
                    type="password"
                    autoComplete={mode === "signup" ? "new-password" : "current-password"}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setError("");
                    }}
                  />
                </>
              )}
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
              {note && (
                <p
                  className="rounded-md bg-emerald-50 px-2.5 py-2 text-xs text-emerald-900"
                  role="status"
                >
                  {note}
                </p>
              )}
              <Button className="w-full" type="submit" disabled={busy}>
                {mode === "signup"
                  ? "Create account"
                  : mode === "reset"
                    ? "Send reset link"
                    : "Sign in"}{" "}
                <ArrowRight size={15} />
              </Button>
              <div className="flex flex-wrap justify-between gap-2 text-sm">
                {mode === "signin" ? (
                  <>
                    <button type="button" className="underline" onClick={() => setMode("signup")}>
                      Create an account
                    </button>
                    <button type="button" className="underline" onClick={() => setMode("reset")}>
                      Forgot password?
                    </button>
                  </>
                ) : (
                  <button type="button" className="underline" onClick={() => setMode("signin")}>
                    Back to sign in
                  </button>
                )}
              </div>
              <Button variant="ghost" className="w-full" asChild>
                <Link to="/">Explore without signing in</Link>
              </Button>
            </form>
          )}
          <small>
            By continuing you agree to our{" "}
            <Link to="/legal/$slug" params={{ slug: "terms" }} className="underline">
              Terms
            </Link>
            ,{" "}
            <Link to="/legal/$slug" params={{ slug: "privacy" }} className="underline">
              Privacy Policy
            </Link>{" "}
            and{" "}
            <Link to="/legal/$slug" params={{ slug: "refund" }} className="underline">
              Refund Policy
            </Link>
            . You must be 18 or older.
          </small>
          <small>
            {apiEnabled
              ? "Your Google email is used only to sign you in. Your phone number is optional."
              : "Nothing is sent anywhere. Your data stays in this browser."}
          </small>
        </div>
      </div>
    </PageFrame>
  );
}

/** The Google "G" mark, in Google's own four colours, as required for a sign-in button. */
function GoogleIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}
