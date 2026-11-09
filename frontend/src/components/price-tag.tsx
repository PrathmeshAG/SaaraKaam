import { formatINR } from "@/lib/sabkaam";

/**
 * A launch price: the list price struck through, the price actually charged, and how much is saved.
 * Shows only the price when there is no higher list price.
 */
export function PriceTag({
  price,
  mrp,
  suffix = "",
}: {
  price: number;
  mrp?: number | undefined;
  suffix?: string;
}) {
  const off = mrp && mrp > price ? Math.round(((mrp - price) / mrp) * 100) : 0;
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2">
      {off > 0 && (
        <s
          className="text-sm font-normal text-muted-foreground"
          aria-label={`List price ${formatINR(mrp!)}`}
        >
          {formatINR(mrp!)}
        </s>
      )}
      <span>
        {formatINR(price)}
        {suffix}
      </span>
      {off > 0 && (
        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
          Launch offer · {off}% off
        </span>
      )}
    </span>
  );
}
