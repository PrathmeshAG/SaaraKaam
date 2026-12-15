import { renderToString } from "react-dom/server";
import { createElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HomePage } from "@/components/pages/home";
import { WorkersPage } from "@/components/pages/workers";
import { ExplorePage } from "@/components/pages/explore";
import { AboutPage } from "@/components/pages/about";
import { safePostLoginPath } from "@/lib/entrypoint-access";

const mockAccess = vi.hoisted(() => ({ businessFlowAccess: false, signedIn: false }));

vi.mock("@/lib/demo-state", () => ({
  useDemoState: () => ({
    state: {
      applications: [],
      bookings: [],
      profile: { city: "Nagpur", locality: "", lat: 21.1458, lng: 79.0882, name: "" },
      settings: { language: "English" },
      categories: [],
      signedIn: mockAccess.signedIn,
    },
    workers: [{ id: "profile-city-worker", name: "Profile city fallback worker", city: "Nagpur", accepting: true }],
    businessFlowAccess: mockAccess.businessFlowAccess,
  }),
}));

vi.mock("@tanstack/react-router", async () => {
  const React = await vi.importActual<typeof import("react")>("react");
  return {
    Link: ({ children, to, ...props }: { children?: ReactNode; to?: unknown; [key: string]: unknown }) =>
      React.createElement("a", { ...props, href: typeof to === "string" ? to : "#" }, children),
    useNavigate: () => () => undefined,
  };
});

vi.mock("@/components/sabkaam-shell", async () => {
  const React = await vi.importActual<typeof import("react")>("react");
  return {
    openHeaderLocationPicker: () => undefined,
    DemoNotice: () => null,
    SectionHeading: ({ title, action }: { title: string; action?: ReactNode }) =>
      React.createElement("section", null, React.createElement("h2", null, title), action),
    PageFrame: ({ title, description, children }: { title: string; description?: string; children: ReactNode }) =>
      React.createElement("main", null, React.createElement("h1", null, title), description, children),
  };
});

vi.mock("@/components/workers/worker-ui", () => ({
  WorkerAvatar: () => null,
  WorkerCard: ({ worker }: { worker: { name: string } }) => createElement("div", null, worker.name),
}));

vi.mock("@/lib/browse-location", async () => {
  const actual = await vi.importActual<typeof import("@/lib/browse-location")>("@/lib/browse-location");
  return { ...actual, useBrowseLocation: () => null };
});
vi.mock("@/lib/use-categories", () => ({ useCategories: () => ({ categories: [], loading: false }) }));
vi.mock("@/lib/i18n", () => ({ useT: () => (key: string) => key }));
vi.mock("@/lib/use-now", () => ({ useNow: () => 0 }));

describe("homepage and About server rendering", () => {
  beforeEach(() => {
    mockAccess.businessFlowAccess = false;
    mockAccess.signedIn = false;
  });

  it("does not render job or business entry points for a normal user", () => {
    const home = renderToString(<HomePage />);
    const about = renderToString(<AboutPage />);

    expect(home).toContain("Earn with your skill");
    expect(home).not.toContain("Find a job");
    expect(home).not.toContain("Hire for your shop");
    expect(about).not.toContain("For businesses and job seekers");
    expect(about).not.toContain("Find work");
    expect(about).not.toContain("job posts");
  });

  it("never displays the signed-in account city as customer browse location", () => {
    mockAccess.signedIn = true;
    const home = renderToString(<HomePage />);
    expect(home).toContain("Apni location set karo");
    expect(home).not.toContain("Nagpur");
    expect(home).toContain("Top rated near you");
    expect(home).not.toContain("Profile city fallback worker");
  });

  it("keeps home, workers and explore empty when a signed-in profile has Nagpur but browse location is unset", () => {
    mockAccess.signedIn = true;
    const home = renderToString(<HomePage />);
    const workers = renderToString(<WorkersPage />);
    const explore = renderToString(<ExplorePage />);

    for (const page of [home, workers, explore]) {
      expect(page).not.toContain("Profile city fallback worker");
      expect(page).not.toContain("Nagpur");
    }
    expect(home).toContain("Top rated near you");
    expect(explore).toContain("Apni location set karo");
    expect(workers).toContain("Browse service categories");
  });

  it("renders the same job and business entry points for an allowlisted user", () => {
    mockAccess.businessFlowAccess = true;
    const home = renderToString(<HomePage />);
    const about = renderToString(<AboutPage />);

    expect(home).toContain("Find a job");
    expect(home).toContain("Hire for your shop");
    expect(about).toContain("For businesses and job seekers");
    expect(about).toContain("Find work");
    expect(about).toContain("job posts");
  });
});

describe("post-login destination policy", () => {
  it("blocks jobs and business destinations for non-allowlisted users", () => {
    expect(safePostLoginPath("/jobs", false)).toBeUndefined();
    expect(safePostLoginPath("/jobs/store-associate", false)).toBeUndefined();
    expect(safePostLoginPath("/business", false)).toBeUndefined();
    expect(safePostLoginPath("/post-job", false)).toBeUndefined();
    expect(safePostLoginPath("/shops/sample-shop", false)).toBeUndefined();
  });

  it("keeps normal users on home or worker routes and preserves allowlisted destinations", () => {
    expect(safePostLoginPath("/", false)).toBe("/");
    expect(safePostLoginPath("/worker", false)).toBe("/worker");
    expect(safePostLoginPath("/worker/setup", false)).toBe("/worker/setup");
    expect(safePostLoginPath("/jobs?type=full-time", true)).toBe("/jobs?type=full-time");
    expect(safePostLoginPath("/business", true)).toBe("/business");
    expect(safePostLoginPath("//external.example", true)).toBeUndefined();
  });
});
