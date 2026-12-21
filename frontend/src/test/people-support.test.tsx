import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ID_VIEW_SECONDS, IdViewer } from "@/components/admin/id-viewer";
import { UserSupport } from "@/components/admin/user-support";
import { WorkerSupport } from "@/components/admin/worker-support";

const mocks = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("@/lib/api", () => ({ api: mocks.api }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  mocks.api.mockReset();
});

const workerView = (over: { canAdjustCredits?: boolean; photo?: string } = {}) => ({
  worker: {
    id: "w1",
    ownerId: "u1",
    name: "Ravi",
    trade: "plumber",
    headline: "",
    city: "Nagpur",
    area: "Dharampeth",
    status: "Live",
    reason: "",
    verified: true,
    accepting: true,
    createdAt: "2026-10-01T10:00:00.000Z",
    plan: "",
    planLeft: 0,
    proUntil: "",
    leadCredits: 4,
    rating: 4.5,
    reviews: 2,
    jobsDone: 3,
    failedJobs: 0,
    noShows: 0,
    jobPrices: { "tap-repair": 250 },
    dayRate: 0,
    workingDays: "Every day",
    hours: "9 AM – 7 PM",
    photo: over.photo ?? "",
    portfolioCount: 0,
  },
  contact: { accountPhone: "98•••••210", listedPhone: "98•••••211", email: "r•••@x.in" },
  wallet: { balance: 240, payouts: [] },
  bookings: [],
  bookingsByStatus: {},
  verification: {
    id: "u1",
    status: "Approved",
    idType: "Aadhaar",
    idLast4: "1234",
    tries: 1,
    submittedAt: "",
    decidedAt: "",
  },
  notes: [],
  canAdjustCredits: over.canAdjustCredits ?? false,
});

describe("ID viewer", () => {
  const details = {
    idType: "Aadhaar",
    idLast4: "1234",
    idNumber: "",
    image: "data:image/jpeg;base64,AAAA",
    selfie: "",
    nameOnId: "Ravi Kumar",
    nameMatches: true,
  };

  it("asks for a reason first, then shows the ID and hides it again by itself", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    mocks.api.mockResolvedValue({ details });
    render(<IdViewer verificationId="u1" status="Approved" idType="Aadhaar" idLast4="1234" />);
    expect(screen.queryByRole("img")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "View ID details" }));
    const go = screen.getByRole("button", { name: "View" }) as HTMLButtonElement;
    expect(go.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Reason for viewing the ID"), {
      target: { value: "Customer dispute" },
    });
    fireEvent.click(go);
    expect(await screen.findByAltText("ID photo")).toBeTruthy();
    expect(mocks.api).toHaveBeenCalledWith(
      "/admin/verifications/u1/view",
      expect.objectContaining({ method: "POST", body: { reason: "Customer dispute" } }),
    );
    act(() => {
      vi.advanceTimersByTime((ID_VIEW_SECONDS - 1) * 1000);
    });
    expect(screen.queryByAltText("ID photo")).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    await waitFor(() => expect(screen.queryByAltText("ID photo")).toBeNull());
  });

  it("can be hidden right away", async () => {
    mocks.api.mockResolvedValue({ details });
    render(<IdViewer verificationId="u1" status="Approved" idType="Aadhaar" idLast4="1234" />);
    fireEvent.click(screen.getByRole("button", { name: "View ID details" }));
    fireEvent.change(screen.getByLabelText("Reason for viewing the ID"), {
      target: { value: "Customer dispute" },
    });
    fireEvent.click(screen.getByRole("button", { name: "View" }));
    await screen.findByAltText("ID photo");
    fireEvent.click(screen.getByRole("button", { name: "Hide now" }));
    expect(screen.queryByAltText("ID photo")).toBeNull();
  });
});

describe("worker support", () => {
  it("sends only the fields that changed, with the reason", async () => {
    mocks.api.mockImplementation(async (path: string) =>
      path.endsWith("/support") ? workerView() : { ok: true },
    );
    render(<WorkerSupport workerId="w1" />);
    const price = await screen.findByLabelText("Starting price for tap repair");
    const save = screen.getByRole("button", { name: "Save changes" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(price, { target: { value: "300" } });
    expect(save.disabled).toBe(true); // a reason is needed
    fireEvent.change(screen.getByPlaceholderText(/At least 10 characters/), {
      target: { value: "Worker asked us on a call" },
    });
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() =>
      expect(mocks.api).toHaveBeenCalledWith(
        "/admin/workers/w1/pricing-hours",
        expect.objectContaining({
          method: "PATCH",
          body: { jobPrices: { "tap-repair": 300 }, reason: "Worker asked us on a call" },
        }),
      ),
    );
  });

  it("shows the lead-credit control only to owners", async () => {
    mocks.api.mockResolvedValue(workerView({ canAdjustCredits: false }));
    const { unmount } = render(<WorkerSupport workerId="w1" />);
    await screen.findByText("Summary");
    expect(screen.queryByLabelText("Credits to add or remove")).toBeNull();
    unmount();
    mocks.api.mockResolvedValue(workerView({ canAdjustCredits: true }));
    render(<WorkerSupport workerId="w1" />);
    expect(await screen.findByLabelText("Credits to add or remove")).toBeTruthy();
  });

  it("keeps contacts masked and lets staff remove a photo only with a reason", async () => {
    mocks.api.mockImplementation(async (path: string) => {
      if (path.endsWith("/support")) return workerView({ photo: "data:image/jpeg;base64,AAAA" });
      if (path.endsWith("/photos")) return { photo: "data:image/jpeg;base64,AAAA", portfolio: [] };
      return { ok: true };
    });
    render(<WorkerSupport workerId="w1" />);
    expect(await screen.findByText("98•••••211")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Show photos/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Remove" }));
    const yes = screen.getByRole("button", { name: "Yes, remove" }) as HTMLButtonElement;
    expect(yes.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Reason for removing the photo"), {
      target: { value: "Photo shows a phone number" },
    });
    fireEvent.click(yes);
    await waitFor(() =>
      expect(mocks.api).toHaveBeenCalledWith(
        "/admin/workers/w1/remove-photo",
        expect.objectContaining({
          body: { target: "photo", reason: "Photo shows a phone number" },
        }),
      ),
    );
  });
});

describe("customer details", () => {
  it("shows the phone masked and reveals it only after a reason", async () => {
    mocks.api.mockImplementation(async (path: string) =>
      path.endsWith("/support")
        ? {
            person: {
              id: "c1",
              name: "Asha",
              status: "Active",
              city: "Nagpur",
              locality: "",
              joinedAt: "2026-10-01T10:00:00.000Z",
              verified: false,
              roleLabel: "",
              workerId: "",
              phone: "95•••••099",
              email: "a•••@x.in",
              teamNote: "",
              acceptedTermsAt: "",
              referralCredit: 0,
            },
            bookings: [],
            payments: [],
            fraud: null,
            notes: [],
          }
        : { value: "9500000099" },
    );
    render(<UserSupport userId="c1" />);
    expect(await screen.findByText("95•••••099")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Show" })[0] as HTMLElement);
    const reason = screen.getByLabelText("Reason for showing the phone");
    const submit = within(reason.parentElement as HTMLElement).getByRole("button", {
      name: "Show",
    }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(reason, { target: { value: "Customer asked us to call" } });
    fireEvent.click(submit);
    expect(await screen.findByText("9500000099")).toBeTruthy();
    expect(mocks.api).toHaveBeenCalledWith(
      "/admin/users/c1/reveal-contact",
      expect.objectContaining({ body: { what: "phone", reason: "Customer asked us to call" } }),
    );
  });
});
