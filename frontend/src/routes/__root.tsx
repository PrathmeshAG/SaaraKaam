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
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { DemoStateProvider } from "@/lib/demo-state";
import { SaaraKaamShell } from "@/components/sabkaam-shell";
import { AlertsPrompt } from "@/components/alerts-prompt";
import { NotificationPopups } from "@/components/notification-popups";
import { Toaster } from "@/components/ui/sonner";
import { registerWorker } from "@/lib/push";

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
      { title: "SaaraKaam | Local work and services" },
      {
        name: "description",
        content: "Find local work, hire people, and book services with SaaraKaam.",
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
      { property: "og:title", content: "SaaraKaam | Local work and services" },
      {
        property: "og:description",
        content: "Find local work, hire people, and book services with SaaraKaam.",
      },
      { property: "og:type", content: "website" },\n      { property: "og:url", content: "https://saarakaam.in/" },\n      { property: "og:image", content: "https://saarakaam.in/og-image.svg" },\n      { property: "og:image:width", content: "1200" },\n      { property: "og:image:height", content: "630" },\n      { property: "og:image:alt", content: "SaaraKaam — Har kaam ke liye, sahi insaan" },
      { name: "twitter:card", content: "summary_large_image" },\n      { name: "twitter:image", content: "https://saarakaam.in/og-image.svg" },
      { name: "twitter:title", content: "SaaraKaam | Local Jobs, Workers & Services in India" },
      { name: "twitter:description", content: "Find local jobs, hire trusted workers, and book everyday services across India with SaaraKaam." },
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
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  useEffect(() => {
    void registerWorker();
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <DemoStateProvider>
        <SaaraKaamShell>
          {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
          <PlaceLists />
          <Outlet />
        </SaaraKaamShell>
        <NotificationPopups />
        <AlertsPrompt />
        <Toaster position="top-center" richColors closeButton />
      </DemoStateProvider>
    </QueryClientProvider>
  );
}
