import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { CheckoutSheet } from "@/components/checkout/razorpay-checkout";
import { useDemoState } from "@/lib/demo-state";
import { type PurchaseRequest, startPurchase } from "@/lib/razorpay";

type SheetProps = Parameters<typeof CheckoutSheet>[0];

/**
 * Pays for a recharge, Pro or a job post.
 * With a backend it opens the real Razorpay window for an order the server priced; the screen never decides the amount.
 * Without one (the demo workspace) it shows the practice checkout instead.
 */
export function PurchaseCheckout({
  purchase,
  ...sheet
}: SheetProps & { purchase: PurchaseRequest }) {
  const { state } = useDemoState();
  const started = useRef(false);
  const latest = useRef({ sheet, purchase, state });
  latest.current = { sheet, purchase, state };

  useEffect(() => {
    if (!sheet.open) {
      started.current = false;
      return;
    }
    if (!state.serverLive) {
      toast.error("Online payment is unavailable. Razorpay is not configured.");
      sheet.onOpenChange(false);
      return;
    }
    if (started.current) return;
    started.current = true;
    void (async () => {
      const { sheet: s, purchase: p, state: st } = latest.current;
      const id = toast.loading("Opening the payment window…");
      try {
        const r = await startPurchase(p, s.title, {
          name: st.profile.name,
          email: st.profile.email,
          phone: st.profile.phone,
        });
        toast.dismiss(id);
        if (r.kind === "demo") {
          s.onOpenChange(false);
          return toast.error("Razorpay is unavailable. Payment has not been started.");
        }
        s.onOpenChange(false);
        if (r.kind === "paid")
          s.onSuccess({
            ok: true,
            method: r.method,
            orderId: r.orderId,
            paymentId: r.paymentId,
            signature: r.signature,
          });
        else if (r.kind === "failed") toast.error(r.reason);
      } catch (e) {
        toast.dismiss(id);
        s.onOpenChange(false);
        toast.error(e instanceof Error ? e.message : "Could not start the payment.");
      }
    })();
  }, [sheet.open, state.serverLive]);

  return null;
}
