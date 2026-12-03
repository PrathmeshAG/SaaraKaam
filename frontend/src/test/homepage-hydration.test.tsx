import { renderToString } from "react-dom/server";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { HomePage } from "@/components/pages/home";

vi.mock("@/lib/demo-state", () => ({
  useDemoState: () => ({
    state: {
      applications: [],
      bookings: [],
      profile: { city: "Nagpur", locality: "", lat: 21.1458, lng: 79.0882, name: "" },
      signedIn: false,
    },
    workers: [],
    businessFlowAccess: false,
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
    SectionHeading: ({ title, action }: { title: string; action?: React.ReactNode }) =>
      React.createElement("section", null, React.createElement("h2", null, title), action),
  };
});

vi.mock("@/components/workers/worker-ui", () => ({
  WorkerAvatar: () => null,
  WorkerCard: () => null,
}));

describe("homepage server rendering", () => {
  it("renders a stable homepage and hides demo job/business links until access is granted", () => {
    const first = renderToString(<HomePage />);
    const second = renderToString(<HomePage />);

    expect(first).toBe(second);
    expect(first).toContain("Earn with your skill");
    expect(first).not.toContain("Find a job");
    expect(first).not.toContain("Hire for your shop");
  });
});
