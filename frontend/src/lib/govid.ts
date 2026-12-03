// Government ID rules shared by the screen and the server: which IDs we take, what each number looks like, and a typo check.
// The checks catch a wrongly typed number early. They do not prove an ID is real: our team looks at the original and the photo.

export const ID_TYPES = ["Aadhaar", "PAN", "Voter ID", "Driving licence", "Passport"] as const;
export type GovIdType = (typeof ID_TYPES)[number];

// Verhoeff checksum: the last digit of an Aadhaar number is a check digit.
const D = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];
const P = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];
export function verhoeffValid(digits: string): boolean {
  let c = 0;
  const rev = digits.split("").reverse();
  for (let i = 0; i < rev.length; i += 1) c = D[c]?.[P[i % 8]?.[Number(rev[i])] ?? 0] ?? 0;
  return c === 0;
}

const FORMATS: Record<GovIdType, { pattern: RegExp; example: string; hint: string }> = {
  Aadhaar: { pattern: /^[2-9]\d{11}$/, example: "2345 6789 0123", hint: "12 digits" },
  PAN: { pattern: /^[A-Z]{5}\d{4}[A-Z]$/, example: "ABCDE1234F", hint: "10 characters: 5 letters, 4 digits, 1 letter" },
  "Voter ID": { pattern: /^[A-Z]{3}\d{7}$/, example: "ABC1234567", hint: "10 characters: 3 letters, then 7 digits" },
  "Driving licence": { pattern: /^[A-Z]{2}\d{2}(\d{2}|\d{4})\d{7}$/, example: "MH12 2011 0062821", hint: "state code, RTO, year and 7 digits (13 or 15 characters)" },
  Passport: { pattern: /^[A-PR-WY][1-9]\d{6}$/, example: "K1234567", hint: "1 letter and 7 digits" },
};
export const idExample = (t: GovIdType) => FORMATS[t].example;
export const idHint = (t: GovIdType) => FORMATS[t].hint;

/** What is stored: capital letters and digits only (spaces, dashes and slashes dropped). */
export const normalizeId = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
/** Why this number cannot be right for this kind of ID, or null. */
export function idProblem(type: GovIdType, raw: string): string | null {
  const n = normalizeId(raw);
  if (!n) return `Enter your ${type} number.`;
  const f = FORMATS[type];
  if (!f.pattern.test(n)) return `That does not look like a ${type} number. It is ${f.hint}, like ${f.example}.`;
  if (type === "Aadhaar" && !verhoeffValid(n)) return "This Aadhaar number does not look right. Check each digit.";
  return null;
}
export const idLast4 = (n: string) => normalizeId(n).slice(-4);
/** Shown on screens that must not reveal the whole number. */
export const maskId = (n: string) => {
  const x = normalizeId(n);
  return `${"•".repeat(Math.max(0, x.length - 4))}${x.slice(-4)}`;
};
