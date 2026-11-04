// Tiny calendar-file builder so a candidate can add an interview to their phone calendar.
const esc = (v: string) =>
  v.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const stamp = (d: Date) =>
  d
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");

/** `date` is YYYY-MM-DD and `time` is HH:mm, both in the shop's local time (floating time, no zone). */
export function buildIcs(input: {
  uid: string;
  title: string;
  date: string;
  time: string;
  where: string;
  details: string;
}) {
  const d = input.date.replace(/-/g, "");
  const t = input.time.replace(":", "");
  const startHour = Number(input.time.slice(0, 2));
  const endT = `${String(Math.min(23, startHour + 1)).padStart(2, "0")}${input.time.slice(3, 5)}`;
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//SaaraKaam//Interview//EN",
    "BEGIN:VEVENT",
    `UID:${esc(input.uid)}@sabkaam`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${d}T${t}00`,
    `DTEND:${d}T${endT}00`,
    `SUMMARY:${esc(input.title)}`,
    `LOCATION:${esc(input.where)}`,
    `DESCRIPTION:${esc(input.details)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}

export function downloadText(filename: string, text: string, mime = "text/calendar") {
  const url = URL.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.replace(/[^\w.-]+/g, "_");
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
