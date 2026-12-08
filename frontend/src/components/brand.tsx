/** The SaaraKaam symbol (navy and teal "S"), from the official logo file. */
export function BrandSymbol({ size = 36 }: { size?: number; animate?: boolean }) {
  return (
    <img
      className="brand-svg"
      src="/logo-symbol.png"
      width={size}
      height={size}
      alt="SaaraKaam"
      decoding="async"
    />
  );
}

export function BrandLogo({ size = 36 }: { size?: number }) {
  return (
    <span className="brand-lockup notranslate" translate="no">
      <BrandSymbol size={size} />
      <span className="brand-word">
        Saara<span>Kaam</span>
      </span>
    </span>
  );
}
