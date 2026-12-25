import { SplashScreen, splashBootScript } from "@/components/splash-screen";
import { CITIES, CITY_NAMES } from "@/lib/geo";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { api } from "@/lib/api";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { DemoStateProvider, useDemoState } from "@/lib/demo-state";
import { GTranslateProvider } from "@/lib/gtranslate";
import { SaaraKaamShell } from "@/components/sabkaam-shell";
import { AlertsPrompt } from "@/components/alerts-prompt";
import { NotificationPopups } from "@/components/notification-popups";
import { Toaster } from "@/components/ui/sonner";
import "@/lib/install";
import { registerWorker } from "@/lib/push";
import { Button } from "@/components/ui/button";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

function PlaceLists() {
  const areas = [...new Set(CITIES.flatMap((c) => c.areas))].sort();
  return (
    <>
      <datalist id="sk-city-list">
        {CITY_NAMES.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <datalist id="sk-area-list">
        {areas.map((a) => (
          <option key={a} value={a} />
        ))}
      </datalist>
    </>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title: "SaaraKaam | Local services" },
      {
        name: "description",
        content: "Book trusted local workmen and everyday services with SaaraKaam.",
      },
      { name: "author", content: "SaaraKaam" },
      { name: "application-name", content: "SaaraKaam" },
      { name: "robots", content: "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" },
      { property: "og:site_name", content: "SaaraKaam" },
      { property: "og:locale", content: "en_IN" },
      { name: "theme-color", content: "#102C4E" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
      { name: "format-detection", content: "telephone=no" },
      { name: "apple-mobile-web-app-title", content: "SaaraKaam" },
      { property: "og:title", content: "SaaraKaam | Local services" },
      {
        property: "og:description",
        content: "Book trusted local workmen and everyday services with SaaraKaam.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "SaaraKaam | Local Workers & Services in India" },
      { name: "twitter:description", content: "Book trusted local workers and everyday services across India with SaaraKaam." },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", href: "/favicon.ico", sizes: "any" },
      { rel: "icon", href: "/icon-192.png", type: "image/png", sizes: "192x192" },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap",
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: splashBootScript }} />
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function PendingDeletionGate({ children }: { children: ReactNode }) {
  const { state, dispatch } = useDemoState();
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!state.serverLive) { setPending(false); return; }
    void api<{ deletionStatus: string | null }>("/me")
      .then((result) => setPending(result.deletionStatus === "pending deletion"))
      .catch(() => setPending(false));
  }, [state.serverLive]);
  const restore = async () => {
    setBusy(true);
    try {
      await api("/me/restore", { body: {} });
      setPending(false);
      toast.success("Your account has been restored.");
      void navigate({ to: "/" });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not restore your account.");
    } finally { setBusy(false); }
  };
  if (!pending) return <>{children}</>;
  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-background/95 p-5">
    <section className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-xl">
      <h1 className="text-xl font-bold">Your account is pending deletion</h1>
      <p className="mt-3 text-sm text-muted-foreground">Your account is hidden and access is paused. You can restore it within 60 days. Nothing is automatically restored.</p>
      <Button className="mt-5 w-full" disabled={busy} onClick={() => void restore()}>{busy ? "Restoring…" : "Restore my account"}</Button>
      <button className="mt-3 w-full text-sm text-muted-foreground underline" type="button" onClick={() => { dispatch({ type: "signOut" }); void navigate({ to: "/welcome" }); }}>Sign out</button>
    </section>
  </div>;
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  useEffect(() => {
    void registerWorker();
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <DemoStateProvider>
        <GTranslateProvider>
          <SaaraKaamShell>
          {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
          <PlaceLists />
          <PendingDeletionGate><Outlet /></PendingDeletionGate>
        </SaaraKaamShell>
        <NotificationPopups />
        <SplashScreen />
        <AlertsPrompt />
        <Toaster position="top-center" richColors closeButton />
        </GTranslateProvider>
      </DemoStateProvider>
    </QueryClientProvider>
  );
}
