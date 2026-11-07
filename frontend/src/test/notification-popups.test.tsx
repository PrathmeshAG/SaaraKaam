import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const toastMock = vi.fn();
vi.mock("sonner", () => ({ toast: (...a: unknown[]) => toastMock(...a) }));
vi.mock("@tanstack/react-router", () => ({ useRouter: () => ({ history: { push: vi.fn() } }) }));

type N = {
  id: string;
  kind: string;
  title: string;
  text: string;
  at: string;
  read: boolean;
  to: string;
};
const note = (id: string, read = false): N => ({
  id,
  kind: "booking",
  title: `T${id}`,
  text: `body ${id}`,
  at: "x",
  read,
  to: "/bookings",
});
let current: { state: Record<string, unknown>; ready: boolean };
vi.mock("@/lib/demo-state", () => ({ useDemoState: () => current }));

const make = (notifications: N[], serverLive = true, notificationsOn = true) => ({
  ready: true,
  state: { serverLive, notifications, settings: { notificationsOn } },
});

describe("notification popups", () => {
  beforeEach(() => toastMock.mockClear());

  it("does not repeat old alerts, but pops up a new one", async () => {
    const { NotificationPopups } = await import("@/components/notification-popups");
    current = make([note("1")]);
    const view = render(<NotificationPopups />);
    expect(toastMock).not.toHaveBeenCalled();
    current = make([note("2"), note("1")]);
    view.rerender(<NotificationPopups />);
    expect(toastMock).toHaveBeenCalledTimes(1);
    expect(toastMock.mock.calls[0]![0]).toBe("T2");
  });

  it("stays quiet when the person turned alerts off or the alert is already read", async () => {
    const { NotificationPopups } = await import("@/components/notification-popups");
    current = make([]);
    const view = render(<NotificationPopups />);
    current = make([note("3", true)]);
    view.rerender(<NotificationPopups />);
    expect(toastMock).not.toHaveBeenCalled();
    current = make([note("4"), note("3", true)], true, false);
    view.rerender(<NotificationPopups />);
    expect(toastMock).not.toHaveBeenCalled();
  });

  it("folds a flood into one line", async () => {
    const { NotificationPopups } = await import("@/components/notification-popups");
    current = make([]);
    const view = render(<NotificationPopups />);
    current = make([note("a"), note("b"), note("c"), note("d")]);
    view.rerender(<NotificationPopups />);
    expect(toastMock).toHaveBeenCalledTimes(1);
    expect(toastMock.mock.calls[0]![0]).toBe("4 new alerts");
  });
});
