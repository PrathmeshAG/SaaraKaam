// Small pieces shared by the customer and worker support screens: a masked contact that needs a reason to show,
// internal notes, and a titled section.
import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import { Time } from "@/components/pages/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export const sectionHeading =
  "mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground";

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-2">
      <h3 className={sectionHeading}>{title}</h3>
      {children}
    </section>
  );
}

/** A number or email shown masked. "Show" asks for a reason, which the server saves in the activity log. */
export function MaskedContact({
  label,
  masked,
  kind,
  reveal,
}: {
  label: string;
  masked: string;
  kind: "phone" | "email";
  reveal: (reason: string) => Promise<string>;
}) {
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      setValue(await reveal(reason.trim()));
      setAsking(false);
      setReason("");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not show this.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="rounded-lg border border-border p-2.5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong>{label}</strong>
        {value ? (
          <a
            className="font-medium underline"
            href={`${kind === "phone" ? "tel" : "mailto"}:${value}`}
          >
            {value}
          </a>
        ) : (
          <span className="flex items-center gap-2">
            <span className="tabular-nums">{masked || "Not on file"}</span>
            {masked && (
              <Button size="sm" variant="outline" onClick={() => setAsking(!asking)}>
                Show
              </Button>
            )}
          </span>
        )}
      </div>
      {asking && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Input
            aria-label={`Reason for showing the ${label.toLowerCase()}`}
            className="max-w-xs"
            placeholder="Why do you need it? (saved in the log)"
            value={reason}
            maxLength={200}
            onChange={(e) => setReason(e.target.value)}
          />
          <Button
            size="sm"
            disabled={busy || reason.trim().length < 5}
            onClick={() => void submit()}
          >
            Show
          </Button>
        </div>
      )}
    </div>
  );
}

export type SupportNote = { at: string; by: string; text: string };

export function SupportNotes({
  notes,
  onAdd,
}: {
  notes: SupportNote[];
  onAdd: (text: string) => Promise<void>;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const add = async () => {
    setBusy(true);
    try {
      await onAdd(text.trim());
      setText("");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the note.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid gap-2 text-sm">
      <Textarea
        aria-label="New internal note"
        value={text}
        maxLength={500}
        placeholder="What was said? What did you do?"
        onChange={(e) => setText(e.target.value)}
      />
      <div>
        <Button size="sm" disabled={busy || text.trim().length < 2} onClick={() => void add()}>
          Add note
        </Button>
      </div>
      {notes.map((n) => (
        <p key={`${n.at}-${n.text.slice(0, 12)}`} className="rounded-lg bg-muted p-2.5">
          {n.text}
          <small className="mt-1 block text-xs text-muted-foreground">
            {n.by} · <Time iso={n.at} />
          </small>
        </p>
      ))}
    </div>
  );
}
