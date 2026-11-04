// SaaraKaam's own loading animation: the "S" mark with a ring and three tools circling it.
import { Hammer, Wrench, Zap } from "lucide-react";

export function BrandLoader({
  label = "Loading",
  variant = "page",
}: {
  label?: string;
  /** page: fills the space. inline: a small block inside a card or list. */
  variant?: "page" | "inline";
}) {
  const size = variant === "page" ? 96 : 64;
  return (
    <div
      className={`brand-loader is-${variant}`}
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      <div className="bl-stage" style={{ width: size, height: size }}>
        <span className="bl-ring" />
        <span className="bl-ring is-two" />
        <span className="bl-orbit">
          <Wrench size={variant === "page" ? 15 : 12} />
        </span>
        <span className="bl-orbit is-b">
          <Hammer size={variant === "page" ? 15 : 12} />
        </span>
        <span className="bl-orbit is-c">
          <Zap size={variant === "page" ? 15 : 12} />
        </span>
        <img
          src="/logo-symbol.png"
          alt=""
          className="bl-mark"
          width={size * 0.42}
          height={size * 0.42}
        />
      </div>
      <p>
        {label}
        <span className="bl-dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
      </p>
    </div>
  );
}
