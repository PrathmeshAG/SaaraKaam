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

const CHROME_UA = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36";
const showAfterLocation = () => window.dispatchEvent(new Event("saarakaam:location-flow-complete"));
const anyDialog = () => screen.queryAllByRole("dialog");
let requestPermission: ReturnType<typeof vi.fn>;
let userAgent: ReturnType<typeof vi.spyOn>;

describe("native location then notification permission", () => {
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
    requestPermission = vi.fn().mockResolvedValue("granted");
    vi.stubGlobal("Notification", { permission: "default", requestPermission });
    userAgent = vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(CHROME_UA);
  });
  afterEach(() => {
    cleanup();
    sessionStorage.clear();
    userAgent.mockRestore();
    vi.unstubAllGlobals();
  });

  it("waits for the location step, then asks Chrome natively with no app dialog", async () => {
    render(<AlertsPrompt />);
    expect(requestPermission).not.toHaveBeenCalled();
    act(() => { showAfterLocation(); });
    expect(requestPermission).toHaveBeenCalledTimes(1);
    expect(anyDialog()).toHaveLength(0);
    expect(screen.queryByText(/Allow notifications/i)).toBeNull();
  });

  it("does not ask for notifications while the Change location dialog is open, then asks after it closes", async () => {
    vi.stubGlobal("navigator", {
      userAgent: CHROME_UA,
      permissions: { query: vi.fn().mockResolvedValue({ state: "denied" }) },
      geolocation: { getCurrentPosition: vi.fn() },
    });
    render(<><HeaderLocationPicker /><AlertsPrompt /></>);
    expect(await screen.findByRole("dialog", { name: "Change location" })).toBeTruthy();
    expect(requestPermission).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("dialog", { name: "Change location" }).querySelector(".area-picker-close") as HTMLButtonElement);
    expect(requestPermission).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog", { name: "Booking updates ke liye notifications allow karein" })).toBeNull();
  });

  it("asks a signed-in worker account for notifications straight away and still shows the location picker", () => {
    mocks.state.value = { signedIn: true, settings: { notificationsOn: true }, profile: { role: "Service provider" } };
    render(<><HeaderLocationPicker autoPrompt={false} /><AlertsPrompt /></>);
    expect(screen.getByRole("button", { name: /Change locality/ })).toBeTruthy();
    expect(requestPermission).toHaveBeenCalledTimes(1);
    expect(anyDialog()).toHaveLength(0);
  });

  it("does not ask a signed-out visitor", () => {
    mocks.state.value = { signedIn: false, settings: { notificationsOn: true }, profile: { role: "Looking for work" } };
    render(<AlertsPrompt />);
    showAfterLocation();
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it.each(["granted", "denied"] as const)("does not ask again when browser permission is %s", (permission) => {
    mocks.pushState.mockReturnValue(permission);
    render(<AlertsPrompt />);
    showAfterLocation();
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it("subscribes to push after the browser grants permission", async () => {
    render(<AlertsPrompt />);
    act(() => { showAfterLocation(); });
    await vi.waitFor(() => expect(mocks.enablePush).toHaveBeenCalled());
    expect(mocks.enablePush).toHaveBeenCalledWith("public-key", expect.any(Function), true);
  });

  it("does not subscribe when the user blocks the browser prompt", async () => {
    requestPermission.mockResolvedValue("denied");
    render(<AlertsPrompt />);
    act(() => { showAfterLocation(); });
    await vi.waitFor(() => expect(requestPermission).toHaveBeenCalled());
    expect(mocks.enablePush).not.toHaveBeenCalled();
  });

  it("asks only once per page load but again on the next app open", () => {
    const first = render(<AlertsPrompt />);
    act(() => { showAfterLocation(); showAfterLocation(); });
    expect(requestPermission).toHaveBeenCalledTimes(1);
    first.unmount();
    resetAlertsPromptForTests();
    render(<AlertsPrompt />);
    act(() => { showAfterLocation(); });
    expect(requestPermission).toHaveBeenCalledTimes(2);
  });

  it("waits for the first tap on browsers that need a user gesture (installed iPhone app)", () => {
    mocks.isIos.mockReturnValue(true);
    mocks.isStandalone.mockReturnValue(true);
    render(<AlertsPrompt />);
    act(() => { showAfterLocation(); });
    expect(requestPermission).not.toHaveBeenCalled();
    fireEvent.pointerDown(document.body);
    expect(requestPermission).toHaveBeenCalledTimes(1);
    fireEvent.pointerDown(document.body);
    expect(requestPermission).toHaveBeenCalledTimes(1);
  });

  it("skips notification onboarding in iOS Safari unless the app is installed", () => {
    mocks.isIos.mockReturnValue(true);
    mocks.isStandalone.mockReturnValue(false);
    render(<AlertsPrompt />);
    showAfterLocation();
    fireEvent.pointerDown(document.body);
    expect(requestPermission).not.toHaveBeenCalled();
  });
});
