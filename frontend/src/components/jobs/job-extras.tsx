import { CalendarPlus, Check, Clock3, MapPin, Phone, ShieldCheck, Users, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { whatsappUrl, formatPhone, maskPhone, telUrl } from "@/lib/contact";
import { bestMapsLink, mapsDirectionsUrl } from "@/lib/geo";
import { buildIcs, downloadText } from "@/lib/ics";
import { type Application, type Job, isDemoPhone } from "@/lib/sabkaam";
import { useDemoState } from "@/lib/demo-state";

/** Where the shop is, shift, perks and how to reach HR. The HR number unlocks once the shop invites you. */
export function JobWhere({ job, unlocked }: { job: Job; unlocked: boolean }) {
  const x = job.extras;
  if (!x) return null;
  const maps = bestMapsLink({ pasted: x.mapsUrl, address: `${x.address}, ${job.location}` });
  const demo = isDemoPhone(x.hrPhone);
  const hasAddress = x.address.trim().length > 0;
  const hasHr = Boolean(x.hrName.trim() || x.hrPhone.trim());
  const callHr = () => {
    if (demo) toast("Demo number", { description: "Sample listings never dial a real phone." });
    else window.location.href = telUrl(x.hrPhone);
  };
  return (
    <>
      <section className="detail-section">
        <h3>Shift & benefits</h3>
        <div className="detail-facts">
          <span>
            <Clock3 size={16} />
            <strong>{x.shift}</strong>
            <small>Working hours</small>
          </span>
          <span>
            <Users size={16} />
            <strong>
              {x.vacancies} opening{x.vacancies > 1 ? "s" : ""}
            </strong>
            <small>{x.experience}</small>
          </span>
        </div>
        {x.perks.length > 0 && (
          <div className="skill-row mt-3">
            {x.perks.map((p) => (
              <span key={p} className="skill-chip">
                {p}
              </span>
            ))}
          </div>
        )}
      </section>
      <section className="detail-section">
        <h3>Where to go</h3>
        {unlocked && hasAddress ? (
          <>
            <p className="flex gap-2">
              <MapPin size={16} className="mt-1 shrink-0" />
              <span>{x.address}</span>
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {maps && (
                <Button asChild variant="outline" size="sm">
                  <a href={maps} target="_blank" rel="noopener noreferrer">
                    <MapPin size={14} /> Open in Google Maps
                  </a>
                </Button>
              )}
              <Button asChild variant="outline" size="sm">
                <a
                  href={mapsDirectionsUrl(`${x.address}, ${job.location}`)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Get directions
                </a>
              </Button>
            </div>
          </>
        ) : (
          <p className="flex gap-2">
            <MapPin size={16} className="mt-1 shrink-0" />
            <span>
              {job.location}
              <small className="block text-xs text-muted-foreground">
                The exact address and the map unlock when the shop invites you for an interview.
              </small>
            </span>
          </p>
        )}
        {(x.interviewDays || x.interviewTime) && (
          <p className="mt-4 text-sm text-muted-foreground">
            Interviews: {[x.interviewDays, x.interviewTime].filter(Boolean).join(", ")}.
            {x.bring.length > 0 && <> Bring: {x.bring.join(", ")}.</>}
          </p>
        )}
        {hasHr && (
          <div className="mt-3 rounded-lg border border-border p-3 text-sm">
            <strong>
              HR: {x.hrName || "Hiring team"}
              {x.hrPhone ? <> · {unlocked ? formatPhone(x.hrPhone) : maskPhone(x.hrPhone)}</> : null}
            </strong>
            {unlocked && x.hrPhone ? (
              <div className="mt-2 flex flex-wrap gap-2">
                <Button size="sm" onClick={callHr}>
                  <Phone size={14} /> Call HR
                </Button>
                {!demo && (
                  <Button asChild size="sm" variant="outline">
                    <a
                      href={whatsappUrl(x.hrPhone, `Hi, I am coming for the ${job.title} interview.`)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      WhatsApp
                    </a>
                  </Button>
                )}
              </div>
            ) : (
              !unlocked && (
                <p className="mt-1 text-xs text-muted-foreground">
                  <ShieldCheck size={12} className="mr-1 inline" />
                  The number unlocks when the shop invites you for an interview. This keeps your own
                  number safe too.
                </p>
              )
            )}
          </div>
        )}
      </section>
    </>
  );
}

/** The interview invite a candidate received, with confirm / can't attend and a calendar download. */
export function InterviewCard({ application, job }: { application: Application; job: Job }) {
  const { dispatch } = useDemoState();
  const iv = application.interview;
  if (!iv) return null;
  const when = new Date(`${iv.date}T${iv.time}:00`).toLocaleString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
  const maps = bestMapsLink({ pasted: iv.mapsUrl, address: iv.address });
  const demo = isDemoPhone(iv.hrPhone);
  return (
    <div className="grid gap-2 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-950">
      <strong className="flex items-center gap-1.5">
        <CalendarPlus size={16} /> Interview invite
      </strong>
      <p>
        <b>{when}</b> at {job.employer}
        <br />
        {iv.address}
      </p>
      {iv.message && <p className="italic">“{iv.message}”</p>}
      {iv.bring.length > 0 && <p>Bring: {iv.bring.join(", ")}</p>}
      <p>
        Ask for {iv.hrName} · {demo ? maskPhone(iv.hrPhone) : formatPhone(iv.hrPhone)}
      </p>
      <div className="flex flex-wrap gap-2">
        {maps && (
          <Button asChild size="sm" variant="outline">
            <a href={maps} target="_blank" rel="noopener noreferrer">
              <MapPin size={14} /> Maps
            </a>
          </Button>
        )}
        {!demo && (
          <Button asChild size="sm" variant="outline">
            <a href={telUrl(iv.hrPhone)}>
              <Phone size={14} /> Call HR
            </a>
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            downloadText(
              "sabkaam-interview.ics",
              buildIcs({
                uid: application.id,
                title: `Interview: ${job.title}`,
                date: iv.date,
                time: iv.time,
                where: iv.address,
                details: `HR: ${iv.hrName}`,
              }),
            )
          }
        >
          <CalendarPlus size={14} /> Add to calendar
        </Button>
      </div>
      {iv.response === "Pending" ? (
        <div className="flex gap-2">
          <Button
            size="sm"
            onClick={() => {
              dispatch({ type: "respondInterview", id: application.id, response: "Confirmed" });
              toast.success("Interview confirmed");
            }}
          >
            <Check size={14} /> I will come
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              dispatch({ type: "respondInterview", id: application.id, response: "Cannot attend" });
              toast("The shop has been told");
            }}
          >
            <X size={14} /> Can’t make it
          </Button>
        </div>
      ) : (
        <p className="font-semibold">
          {iv.response === "Confirmed"
            ? "You confirmed this interview."
            : "You said you cannot attend."}
        </p>
      )}
    </div>
  );
}
