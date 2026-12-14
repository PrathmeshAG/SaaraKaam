import { Camera } from "lucide-react";
import { useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { ID_TYPES, type GovIdType, idExample, idHint } from "@/lib/govid";
import { compressIdPhoto } from "@/lib/id-photo";

/** The government ID a worker gives: which ID, its full number, and a photo of it. Used at registration and for older profiles. */
export function IdFields({
  idType,
  onIdType,
  idNumber,
  onIdNumber,
  image,
  onImage,
  numberError,
  imageError,
}: {
  idType: GovIdType;
  onIdType: (t: GovIdType) => void;
  idNumber: string;
  onIdNumber: (n: string) => void;
  image: string;
  onImage: (dataUrl: string) => void;
  numberError?: string | undefined;
  imageError?: string | undefined;
}) {
  const pick = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const choose = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setProblem("");
    try {
      onImage(await compressIdPhoto(file));
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Could not use that picture.");
    } finally {
      setBusy(false);
      if (pick.current) pick.current.value = "";
    }
  };
  return (
    <>
      <div className="grid gap-1 text-sm font-medium">
        <span>ID type <span className="text-destructive">*</span></span>
        <details className="worker-id-type-picker">
          <summary aria-label="Choose ID type">{idType}</summary>
          <div className="worker-id-type-options" role="listbox" aria-label="ID type">
            {ID_TYPES.map((t) => (
              <button
                key={t}
                type="button"
                role="option"
                aria-selected={idType === t}
                onClick={(e) => {
                  onIdType(t);
                  e.currentTarget.closest("details")?.removeAttribute("open");
                }}
              >
                {t}
              </button>
            ))}
          </div>
        </details>
      </div>
      <label className="grid gap-1 text-sm font-medium">
        {idType} number <span className="text-destructive">*</span>
        <Input
          value={idNumber}
          maxLength={24}
          autoComplete="off"
          autoCapitalize="characters"
          placeholder={idExample(idType)}
          onChange={(e) => onIdNumber(e.target.value)}
          aria-invalid={Boolean(numberError)}
        />
        <span className="text-xs font-normal text-muted-foreground">{idHint(idType)}</span>
        {numberError && (
          <em className="form-error" role="alert">
            {numberError}
          </em>
        )}
      </label>
      <div className="grid gap-2 text-sm font-medium">
        Photo of the ID <span className="text-destructive">*</span>
        <input
          ref={pick}
          type="file"
          accept="image/*"
          className="sr-only"
          id="id-photo"
          onChange={(e) => void choose(e.target.files?.[0])}
        />
        <div className="flex flex-wrap items-center gap-3">
          <label
            htmlFor="id-photo"
            className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm font-medium"
          >
            <Camera size={15} /> {busy ? "Preparing…" : image ? "Change photo" : "Take or choose a photo"}
          </label>
          {image && <img src={image} alt="The ID photo you chose" className="h-20 w-auto rounded-md border border-border object-contain" />}
        </div>
        <span className="text-xs font-normal text-muted-foreground">
          Upload a clear front-side photo in good light. Only our verification team can see it.
        </span>
        {(problem || imageError) && (
          <em className="form-error" role="alert">
            {problem || imageError}
          </em>
        )}
      </div>
    </>
  );
}
