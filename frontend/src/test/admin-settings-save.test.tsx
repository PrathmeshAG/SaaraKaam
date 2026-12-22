import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AdminSettingsPage } from "@/components/admin/settings";
import { defaultAdminSettings } from "@/lib/admin-data";

const mocks = vi.hoisted(() => ({
  dispatch: vi.fn(),
  state: {
    adminSettings: {} as Record<string, unknown>,
    audit: [] as never[],
    adminLive: true,
  },
}));

vi.mock("@/lib/demo-state", () => ({
  nowIso: vi.fn(() => "2026-12-18T00:00:00.000Z"),
  useDemoState: () => ({
    state: mocks.state,
    dispatch: mocks.dispatch,
    resetDemo: vi.fn(),
  }),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn() },
}));

describe("AdminSettingsPage save", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.state.adminSettings = {
      ...defaultAdminSettings(),
      leftoverFromOldVersion: 7,
    };
    mocks.state.audit = [];
    mocks.state.adminLive = true;
  });

  it("sends only changed settings fields", () => {
    render(<AdminSettingsPage />);

    const visitsInput = screen.getByLabelText(/New worker = first/);
    expect(visitsInput).toHaveValue("1");

    fireEvent.change(visitsInput, { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));

    expect(mocks.dispatch).toHaveBeenCalledTimes(1);
    expect(mocks.dispatch).toHaveBeenCalledWith({
      type: "updateAdminSettings",
      patch: { newWorkerVisits: 2 },
      at: "2026-12-18T00:00:00.000Z",
    });
  });

  it("does not dispatch when nothing changed", () => {
    render(<AdminSettingsPage />);

    const saveButton = screen.getByRole("button", { name: "Save settings" });
    expect(saveButton).toBeDisabled();
    fireEvent.submit(saveButton.closest("form")!);

    expect(mocks.dispatch).not.toHaveBeenCalled();
  });
});
