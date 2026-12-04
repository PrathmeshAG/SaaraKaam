import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Worker } from "@/lib/workers";
import { WORKER_PLANS } from "@/lib/payments";
import { ProTab } from "@/components/workers/worker-tools";

const mocks = vi.hoisted(() => ({
  state: {
    bookings: [] as unknown[],
    workRequests: [] as unknown[],
    adminSettings: { freeLeads: 1 },
  },
  dispatch: vi.fn(),
}));

vi.mock("@/lib/demo-state", () => ({
  useDemoState: () => ({ state: mocks.state, dispatch: mocks.dispatch }),
}));

vi.mock("@/lib/worker-plan-pricing", () => ({
  useWorkerPlanPricing: () => ({
    loading: false, error: "", reload: vi.fn(),
    plans: [
      { id: "mistri", name: "Mistri", price: 129, offerActive: false },
      { id: "karigar", name: "Karigar", price: 199, offerActive: false },
      { id: "ustaad", name: "Ustaad", price: 499, offerActive: false },
    ],
  }),
}));

vi.mock("@/components/checkout/purchase-checkout", () => ({
  PurchaseCheckout: () => null,
}));

vi.mock("@/components/sabkaam-shell", async () => {
  const React = await vi.importActual<typeof import("react")>("react");
  return {
    SectionHeading: ({ title }: { title: string }) => React.createElement("h2", null, title),
  };
});

const worker = (overrides: Partial<Worker> = {}) =>
  ({
    id: "worker-1",
    status: "Live",
    leadCredits: 6,
    plan: "karigar",
    planLeft: 5,
    ...overrides,
  }) as Worker;

describe("worker plans render", () => {
  beforeEach(() => {
    mocks.state.bookings = [];
    mocks.state.workRequests = [];
    mocks.dispatch.mockClear();
  });

  it("renders server-provided prices, shared SLA copy and Premium Ustaad tag", () => {
    render(<ProTab me={worker()} />);

    expect(screen.getByText("6 customers left")).toBeInTheDocument();
    expect(screen.getByText("Priority support: we reply within 2 hours when you send a request from the Support page")).toBeInTheDocument();
    expect(screen.getByText("Priority support when you send a request from the Support page")).toBeInTheDocument();
    expect(screen.getByText("★ Premium Ustaad")).toBeInTheDocument();
    expect(screen.queryByText("Launch offer")).not.toBeInTheDocument();
    expect(screen.getByText("₹129")).toBeInTheDocument();
    expect(screen.getByText("₹199")).toBeInTheDocument();
    expect(screen.getByText("₹499")).toBeInTheDocument();
  });

  it("keeps higher-plan-locked actions readable and disabled without dimming the cards", () => {
    render(<ProTab me={worker({ plan: "ustaad", planLeft: 10, leadCredits: 11 })} />);

    const locked = screen.getAllByRole("button", { name: "Not available: a higher plan is on" })[0]!;
    expect(locked).toBeDisabled();
    expect(locked).toHaveClass("plan-action-unavailable");
    expect(locked.closest("article")).not.toHaveClass("is-dim");
  });

  it("shows the current-plan state separately from the Premium Ustaad tag", () => {
    render(<ProTab me={worker({ plan: "ustaad", planLeft: 10, leadCredits: 11 })} />);

    expect(screen.getByText("★ Premium Ustaad")).toBeInTheDocument();
    expect(screen.getByText("Current plan")).toBeInTheDocument();
  });

  it("does not advertise Mistri chat support because the plan has no support-team live chat", () => {
    const mistri = WORKER_PLANS.find((plan) => plan.id === "mistri");
    expect(mistri?.features.join(" ").toLowerCase()).not.toContain("chat support");
    render(<ProTab me={worker({ plan: "mistri", planLeft: 3, leadCredits: 4 })} />);
    const cards = screen.getAllByRole("article");
    expect(within(cards[1]!).queryByText(/chat support/i)).not.toBeInTheDocument();
  });
});
