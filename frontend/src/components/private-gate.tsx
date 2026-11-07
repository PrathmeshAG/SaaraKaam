import { Link, useRouterState } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { EmptyState } from "@/components/pages/shared";
import { Button } from "@/components/ui/button";
import { apiEnabled, getToken } from "@/lib/api";
import { useDemoState } from "@/lib/demo-state";

/** Pages that only make sense for a signed-in person: their own bookings, chats, alerts, profile and money. */
const PRIVATE = [
  "/profile",
  "/business",
  "/messages",
  "/notifications",
  "/bookings",
  "/activity",
  "/payments",
  "/settings",
  "/history",
  "/checkout",
  "/worker",
];
const isPrivate = (path: string) => PRIVATE.some((p) => path === p || path.startsWith(`${p}/`));

/**
 * With a backend, a visitor who is not signed in gets a sign-in prompt instead of an empty or invented page.
 * Nothing is decided until the browser has started, so the server and browser HTML always match.
 */
export function PrivateGate({ children }: { children: ReactNode }) {
  const { state, ready } = useDemoState();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!apiEnabled || !isPrivate(pathname) || pathname === "/worker/setup") return <>{children}</>;
  if (!mounted || !ready) return null;
  if (state.signedIn || getToken() !== "") return <>{children}</>;
  return (
    <div className="page-container">
      <EmptyState
        title="Sign in to continue."
        text="This page shows your own bookings, messages and profile. Sign in with Google and it will be yours."
        action={
          <Button asChild>
            <Link to="/welcome" search={{ next: pathname }}>
              Sign in <ArrowRight size={15} />
            </Link>
          </Button>
        }
      />
    </div>
  );
}
