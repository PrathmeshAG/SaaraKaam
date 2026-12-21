import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { nowIso, useDemoState } from "@/lib/demo-state";
import type { Worker } from "@/lib/workers";

export function ForgiveFailedJob({ worker }: { worker: Worker }) {
  const { dispatch } = useDemoState();
  const failed = worker.failedJobs ?? 0;
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(1);
  const [note, setNote] = useState("");
  if (failed <= 0) return null;
  const close = () => { setOpen(false); setCount(1); setNote(""); };
  const ready = note.trim().length >= 3;
  return <>
    <Button size="sm" variant="outline" onClick={() => setOpen(true)}>Forgive failed job</Button>
    <Dialog open={open} onOpenChange={(next) => next ? setOpen(true) : close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Forgive failed jobs for {worker.name}</DialogTitle>
          <DialogDescription>This worker has {failed} failed {failed === 1 ? "job" : "jobs"}. Only this count changes: no-show strikes and wallet money stay as they are. The reason is saved in the audit log.</DialogDescription>
        </DialogHeader>
        <label className="grid gap-1 text-sm font-medium">How many to forgive
          <select className="full-select" aria-label="How many failed jobs to forgive" value={count} onChange={(e) => setCount(Number(e.target.value))}>
            {Array.from({ length: Math.min(failed, 10) }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-medium">Reason (required)
          <Textarea aria-label="Reason for forgiving" value={note} maxLength={200} placeholder="For example: hospital emergency, customer confirmed the delay" onChange={(e) => setNote(e.target.value)} />
        </label>
        <DialogFooter>
          <Button variant="ghost" onClick={close}>Cancel</Button>
          <Button disabled={!ready} onClick={() => {
            dispatch({ type: "forgiveFailedJob", id: worker.id, count, note: note.trim(), at: nowIso() });
            toast.success(`${worker.name}: ${count} failed ${count === 1 ? "job" : "jobs"} forgiven`);
            close();
          }}>Forgive</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}
