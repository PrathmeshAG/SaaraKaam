// The basic resume a job seeker keeps once and attaches to every application. Pure helpers.
import { cleanText, containsPhoneNumber } from "./contact.js";

export type Resume = {
  fullName: string;
  age: number;
  education: string;
  experienceYears: number;
  lastJob: string;
  skills: string[];
  languages: string[];
  about: string;
  /** Optional link to a resume the person keeps elsewhere (Google Drive, LinkedIn). */
  link: string;
};
export const EDUCATION = [
  "Below 10th",
  "10th pass",
  "12th pass",
  "ITI / Diploma",
  "Graduate",
  "Post graduate",
] as const;
export const emptyResume = (): Resume => ({
  fullName: "",
  age: 0,
  education: "",
  experienceYears: 0,
  lastJob: "",
  skills: [],
  languages: [],
  about: "",
  link: "",
});
export const isSafeLink = (url: string) =>
  /^https:\/\/[A-Za-z0-9.-]+\.[A-Za-z]{2,}(\/[^\s]*)?$/.test(url);

/** Cleans what the person typed. Returns the resume or the first problem in plain words. */
export function checkResume(
  input: Partial<Resume>,
): { ok: true; resume: Resume } | { ok: false; error: string } {
  const r: Resume = {
    fullName: cleanText(input.fullName ?? "", 60),
    age: Math.round(Number(input.age) || 0),
    education: cleanText(input.education ?? "", 40),
    experienceYears: Math.max(0, Math.min(60, Math.round(Number(input.experienceYears) || 0))),
    lastJob: cleanText(input.lastJob ?? "", 80),
    skills: (input.skills ?? [])
      .map((s) => cleanText(s, 30))
      .filter(Boolean)
      .slice(0, 12),
    languages: (input.languages ?? [])
      .map((s) => cleanText(s, 20))
      .filter(Boolean)
      .slice(0, 8),
    about: cleanText(input.about ?? "", 400),
    link: (input.link ?? "").trim().slice(0, 300),
  };
  if (r.fullName.length < 2) return { ok: false, error: "Enter your full name." };
  if (r.age < 18 || r.age > 70)
    return { ok: false, error: "You must be 18 or older (up to 70) to apply." };
  if (!r.education) return { ok: false, error: "Choose your education." };
  if (containsPhoneNumber(`${r.about} ${r.lastJob}`))
    return { ok: false, error: "Do not write phone numbers in your resume." };
  if (r.link && !isSafeLink(r.link))
    return { ok: false, error: "The resume link must start with https://" };
  return { ok: true, resume: r };
}
