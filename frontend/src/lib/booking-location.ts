export type AddressLabel = "home" | "office" | "other";

export function addressLabelProblem(label: AddressLabel | undefined, note: string): string | null {
  return label === "other" && !note.trim() ? "Enter a name for this address." : null;
}

/** Optional fields preserve the pre-label booking payload when no chip is selected. */
export function addressLabelFields(label: AddressLabel | undefined, note: string): {
  addressLabel?: AddressLabel;
  addressLabelNote?: string;
} {
  if (!label) return {};
  return {
    addressLabel: label,
    ...(label === "other" ? { addressLabelNote: note.trim().slice(0, 30) } : {}),
  };
}
