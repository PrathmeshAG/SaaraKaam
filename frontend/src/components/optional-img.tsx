// An image from /public/img that is simply left out until the file exists, so the page never shows a broken picture.
import { useState } from "react";

export function OptionalImg({
  src,
  alt = "",
  className,
  width,
  height,
}: {
  src: string;
  alt?: string;
  className?: string;
  width?: number;
  height?: number;
}) {
  const [ok, setOk] = useState(true);
  if (!ok) return null;
  return (
    <img
      src={src}
      alt={alt}
      className={className}
      width={width}
      height={height}
      loading="lazy"
      decoding="async"
      onError={() => setOk(false)}
    />
  );
}
