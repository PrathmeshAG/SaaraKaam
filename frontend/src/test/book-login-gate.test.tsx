import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WorkerListingCard } from "@/components/workers/worker-listing-card";
import { seedWorkers } from "@/lib/workers";
import { workerProfilePath } from "@/lib/worker-seo";
import { safePostLoginPath } from "@/lib/entrypoint-access";

const nav = vi.hoisted(() => ({ navigate: vi.fn(), signedIn: false, token: "" }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, params: _p, ...rest }: { children: ReactNode; to: string; params?: unknown }) => (
    <a href={to} {...(rest as object)}>{children}</a>
  ),
  useNavigate: () => nav.navigate,
}));
vi.mock("@/lib/api", () => ({ apiEnabled: true, getToken: () => nav.token }));
vi.mock("@/lib/demo-state", async () => {
  const { defaultAdminSettings } = await import("@/lib/admin-data");
  return { useDemoState: () => ({ state: { signedIn: nav.signedIn, adminSettings: defaultAdminSettings() } }) };
});
vi.mock("@/lib/use-categories", () => ({ useCategories: () => ({ categories: [] }) }));

const worker = seedWorkers()[0]!;
const ctx = { city: worker.city, area: "", budget: 0 } as never;

describe("Book button asks for sign in before the booking steps", () => {
  beforeEach(() => nav.navigate.mockClear());

  it("sends a signed-out visitor to sign in, then back to this worker", () => {
    nav.signedIn = false; nav.token = "";
    render(<WorkerListingCard worker={worker} ctx={ctx} />);
    fireEvent.click(screen.getByText(/^Book/));
    const canonicalWorkerUrl = workerProfilePath(worker);
    expect(safePostLoginPath(canonicalWorkerUrl, false)).toBe(canonicalWorkerUrl);
    expect(nav.navigate).toHaveBeenCalledWith({ to: "/welcome", search: { next: canonicalWorkerUrl } });
  });

  it("also does it when the page still says signed in but the server session is gone", () => {
    nav.signedIn = true; nav.token = "";
    render(<WorkerListingCard worker={worker} ctx={ctx} />);
    fireEvent.click(screen.getByText(/^Book/));
    expect(nav.navigate).toHaveBeenCalledTimes(1);
  });

  it("lets a signed-in person straight through to the worker page", () => {
    nav.signedIn = true; nav.token = "t";
    render(<WorkerListingCard worker={worker} ctx={ctx} />);
    fireEvent.click(screen.getByText(/^Book/));
    expect(nav.navigate).not.toHaveBeenCalled();
  });
});
