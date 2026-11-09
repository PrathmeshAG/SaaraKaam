import type { ReactNode } from "react";

/** Finds a 4-digit visit code written next to the word "code" in an alert, e.g. "Show the visit code 4821 to Ravi". */
export function findCode(text: string): string | null {
  const m = /\bcode\s*:?\s*(\d{4})\b/i.exec(text);
  return m ? (m[1] ?? null) : null;
}

/** Four big boxes, one per digit, so a code in an alert cannot be misread. */
export function OtpBoxes({ code, label }: { code: string; label?: string }) {
  return (
    <div className="otp-alert" role="group" aria-label={`Visit code ${code.split("").join(" ")}`}>
      {label && <small>{label}</small>}
      <div>
        {code.split("").map((d, i) => (
          <b key={i}>{d}</b>
        ))}
      </div>
    </div>
  );
}

/** An alert's text; when it carries a visit code, the code is pulled out and shown in four boxes underneath. */
export function AlertText({ text }: { text: string }): ReactNode {
  const code = findCode(text);
  if (!code) return text;
  return (
    <>
      <span>
        {text
          .replace(code, "")
          .replace(/\s{2,}/g, " ")
          .trim()}
      </span>
      <OtpBoxes code={code} label="Visit code" />
    </>
  );
}
