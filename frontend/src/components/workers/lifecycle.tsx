import { Camera, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { compressImage, imageProblem } from "@/lib/image";
import { MAX_PROOF_PHOTOS, type FlowEvent } from "@/lib/flow";

/** Up to four small job photos. Used for "before" and "after" proof. */
export function ProofPicker({
  value,
  onChange,
  label,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  label: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const add = async (files: FileList | null) => {
    if (!files) return;
    setBusy(true);
    const next = [...value];
    for (const file of Array.from(files)) {
      if (next.length >= MAX_PROOF_PHOTOS) break;
      const problem = imageProblem(file);
      if (problem) {
        toast.error(problem);
        continue;
      }
      try {
        next.push(await compressImage(file, 900, 0.7));
      } catch {
        toast.error("That photo could not be read. Try another one.");
      }
    }
    setBusy(false);
    onChange(next);
    if (input.current) input.current.value = "";
  };
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {value.map((src, i) => (
          <span key={i} className="relative">
            <img
              loading="lazy"
              decoding="async"
              src={src}
              alt={`${label} ${i + 1}`}
              className="h-16 w-16 rounded-md object-cover"
            />
            <button
              type="button"
              aria-label={`Remove photo ${i + 1}`}
              className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-foreground text-background"
              onClick={() => onChange(value.filter((_, j) => j !== i))}
            >
              <X size={11} />
            </button>
          </span>
        ))}
        {value.length < MAX_PROOF_PHOTOS && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => input.current?.click()}
            className="h-16 w-16 flex-col gap-0.5 !px-0 text-[11px]"
          >
            {busy ? <span className="spinner" /> : <Camera size={16} />}
            {label}
          </Button>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        capture="environment"
        className="sr-only"
        aria-label={label}
        onChange={(e) => void add(e.target.files)}
      />
    </div>
  );
}

export function ProofGallery({ title, photos }: { title: string; photos: string[] }) {
  if (!photos.length) return null;
  return (
    <div>
      <p className="mb-1 text-xs font-medium text-muted-foreground">{title}</p>
      <div className="flex flex-wrap gap-2">
        {photos.map((src, i) => (
          <a key={i} href={src} target="_blank" rel="noopener noreferrer">
            <img
              loading="lazy"
              decoding="async"
              src={src}
              alt={`${title} ${i + 1}`}
              className="h-20 w-20 rounded-md object-cover"
            />
          </a>
        ))}
      </div>
    </div>
  );
}

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });

/** The story of one booking, oldest first. Both sides see the same lines. */
export function Timeline({ events }: { events: FlowEvent[] }) {
  if (!events.length) return null;
  return (
    <ol className="grid gap-2 border-l border-border pl-4 text-sm">
      {events.map((e, i) => (
        <li key={i} className="relative">
          <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-primary" />
          {e.label}
          <small className="block text-xs text-muted-foreground">{when(e.at)}</small>
        </li>
      ))}
    </ol>
  );
}
