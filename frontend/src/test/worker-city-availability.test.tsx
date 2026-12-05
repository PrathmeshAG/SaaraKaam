import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CITIES } from "@/lib/geo";
import { CityCombobox } from "@/components/ui/city-combobox";
import { canSaveWorkerCity } from "@/lib/worker-city";

function StatefulCityCombobox({
  onChange = () => {},
}: {
  onChange?: (value: string) => void;
}) {
  const [value, setValue] = useState("");
  return (
    <CityCombobox
      value={value}
      onChange={(nextValue) => {
        setValue(nextValue);
        onChange(nextValue);
      }}
    />
  );
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("worker supported-city picker", () => {
  it("shows only the supported CITIES list and has no free-text selection", () => {
    const onChange = vi.fn();
    render(<CityCombobox value="" onChange={onChange} />);
    fireEvent.focus(screen.getByRole("combobox"));

    const options = screen.getAllByRole("option");
    expect(options).toHaveLength(CITIES.length);
    expect(options.map((option) => option.textContent?.trim())).toEqual(
      CITIES.map((city) => city.name),
    );
    expect(screen.queryByText(/Use .* as entered/i)).toBeNull();
  });

  it("shows the unavailable-city message without a CTA when the URL is empty", () => {
    vi.stubEnv("VITE_WORKER_CITY_REQUEST_URL", "");
    render(<StatefulCityCombobox />);
    const input = screen.getByRole("combobox");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "Goa" } });

    expect(screen.getByText("Aapka shehar abhi live nahi hai")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Meri city add karo" })).toBeNull();
    expect(screen.queryByRole("option", { name: /Goa/i })).toBeNull();
  });

  it("shows the configured city-request link in a new tab", () => {
    vi.stubEnv("VITE_WORKER_CITY_REQUEST_URL", "https://forms.gle/example");
    render(<StatefulCityCombobox />);
    const input = screen.getByRole("combobox");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "Goa" } });

    const link = screen.getByRole("link", { name: "Meri city add karo" });
    expect(link.getAttribute("href")).toBe("https://forms.gle/example");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
  });

  it("commits a supported city only when the user chooses a listed option", () => {
    const onChange = vi.fn();
    render(<StatefulCityCombobox onChange={onChange} />);
    const input = screen.getByRole("combobox");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "Pun" } });
    fireEvent.click(screen.getByRole("option", { name: /Pune/i }));
    expect(onChange).toHaveBeenLastCalledWith("Pune");
  });
});

describe("worker city save compatibility", () => {
  it("allows a supported city and rejects an unsupported new city", () => {
    expect(canSaveWorkerCity("Nagpur")).toBe(true);
    expect(canSaveWorkerCity("Goa")).toBe(false);
  });

  it("allows an unchanged legacy city but rejects changing it to another unsupported city", () => {
    expect(canSaveWorkerCity("LegacyTown", "LegacyTown")).toBe(true);
    expect(canSaveWorkerCity("Goa", "LegacyTown")).toBe(false);
    expect(canSaveWorkerCity("Pune", "LegacyTown")).toBe(true);
  });
});
