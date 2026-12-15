import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AlertsPrompt, resetAlertsPromptForTests } from "@/components/alerts-prompt";
import { HeaderLocationPicker } from "@/components/header-location-picker";
import { resetLocationFlowForTests } from "@/lib/location-flow";

const mocks = vi.hoisted(() => ({
  state: { value: { signedIn: true, settings: { notificationsOn: true }, profile: { role: "Looking for work" } } },
  api: vi.fn(),
  enablePush: vi.fn(),
  pushState: vi.fn(),
  isIos: vi.fn(),
  isStandalone: vi.fn(),
}));
vi.mock("@/lib/demo-state", () => ({ useDemoState: () => ({ state: mocks.state.value, ready: true }) }));
vi.mock("@/lib/api", () => ({ api: mocks.api }));
vi.mock("@/lib/push", () => ({
  enablePush: mocks.enablePush,
  pushState: mocks.pushState,
  isIos: mocks.isIos,
  isStandalone: mocks.isStandalone,
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

const showAfterLocation = () => window.dispatchEvent(new Event("saarakaam:location-flow-complete"));

describe("location then notification onboarding", () => {
  beforeEach(() => {
    sessionStorage.clear();
    resetLocationFlowForTests();
    resetAlertsPromptForTests();
    mocks.state.value = { signedIn: true, settings: { notificationsOn: true }, profile: { role: "Looking for work" } };
    mocks.api.mockReset().mockResolvedValue({ push: { publicKey: "public-key" } });
    mocks.enablePush.mockReset().mockResolvedValue({ ok: true, message: "Phone alerts are on for this device." });
    mocks.pushState.mockReset().mockReturnValue("default");
    mocks.isIos.mockReset().mockReturnValue(false);
    mocks.isStandalone.mockReset().mockReturnValue(false);
    vi.stubGlobal("Notification", { permission: "default", requestPermission: vi.fn().mockResolvedValue("granted") });
  });
  afterEach(() => {
    cleanup();
    sessionStorage.clear();
    vi.unstubAllGlobals();
  });

  it("waits for location completion before showing the notification dialog", () => {
    render(<AlertsPrompt />);
    expect(screen.queryByRole("dialog", { name: "Booking updates ke liye notifications allow karein" })).toBeNull();
    act(() => { showAfterLocation(); });
    expect(screen.getByRole("dialog", { name: "Booking updates ke liye notifications allow karein" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Allow notifications" })).toBeTruthy();
  });

  it("never shows the location and notification dialogs at the same time", async () => {
    vi.stubGlobal("navigator", {
      permissions: { query: vi.fn().mockResolvedValue({ state: "denied" }) },
      geolocation: { getCurrentPosition: vi.fn() },
    });
    render(<><HeaderLocationPicker /><AlertsPrompt /></>);
    expect(await screen.findByRole("dialog", { name: "Change location" })).toBeTruthy();
    expect(screen.queryByRole("dialog", { name: "Booking updates ke liye notifications allow karein" })).toBeNull();
    fireEvent.click(screen.getByRole("dialog", { name: "Change location" }).querySelector(".area-picker-close") as HTMLButtonElement);
    expect(screen.getByRole("dialog", { name: "Booking updates ke liye notifications allow karein" })).toBeTruthy();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("shows only the notification dialog for a signed-in worker account", () => {
    mocks.state.value = { signedIn: true, settings: { notificationsOn: true }, profile: { role: "Service provider" } };
    render(<AlertsPrompt />);
    expect(screen.getByRole("dialog", { name: "Booking updates ke liye notifications allow karein" })).toBeTruthy();
  });

  it("shows only notifications and no location picker for a worker account", () => {
    mocks.state.value = { signedIn: true, settings: { notificationsOn: true }, profile: { role: "Service provider" } };
    render(<><HeaderLocationPicker autoPrompt={false} /><AlertsPrompt /></>);
    expect(screen.queryByRole("button", { name: /Change locality/ })).toBeNull();
    expect(screen.getByRole("dialog", { name: "Booking updates ke liye notifications allow karein" })).toBeTruthy();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("does not show a notification dialog to a signed-out visitor", () => {
    mocks.state.value = { signedIn: false, settings: { notificationsOn: true }, profile: { role: "Looking for work" } };
    render(<AlertsPrompt />);
    showAfterLocation();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it.each(["granted", "denied"] as const)("does not ask again when browser permission is %s", (permission) => {
    mocks.pushState.mockReturnValue(permission);
    render(<AlertsPrompt />);
    showAfterLocation();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("requests browser notification permission directly from the Allow tap before loading push configuration", async () => {
    const requestPermission = vi.fn().mockResolvedValue("granted");
    vi.stubGlobal("Notification", { permission: "default", requestPermission });
    const order: string[] = [];
    requestPermission.mockImplementation(async () => { order.push("permission"); return "granted"; });
    mocks.api.mockImplementation(async () => { order.push("config"); return { push: { publicKey: "public-key" } }; });
    render(<AlertsPrompt />);
    act(() => { showAfterLocation(); });
    fireEvent.click(screen.getByRole("button", { name: "Allow notifications" }));
    expect(requestPermission).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(mocks.enablePush).toHaveBeenCalled());
    expect(order[0]).toBe("permission");
    expect(mocks.enablePush).toHaveBeenCalledWith("public-key", expect.any(Function), true);
  });

  it("skips notification onboarding in iOS Safari unless the app is installed", () => {
    mocks.isIos.mockReturnValue(true);
    mocks.isStandalone.mockReturnValue(false);
    render(<AlertsPrompt />);
    showAfterLocation();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
