import type { ReactNode } from "react";
import type { ArtKey } from "@/lib/sabkaam";

// Original vector illustrations drawn for SaaraKaam. Colours come from CSS variables
// (see .art in premium.css) so they follow the active palette.
const spark = (x: number, y: number, s = 6) => (
  <path
    className="art-spark"
    d={`M${x} ${y - s}L${x + s / 3} ${y - s / 3}L${x + s} ${y}L${x + s / 3} ${y + s / 3}L${x} ${y + s}L${x - s / 3} ${y + s / 3}L${x - s} ${y}L${x - s / 3} ${y - s / 3}Z`}
    fill="var(--a-amber)"
  />
);

const glyphs: Record<ArtKey, ReactNode> = {
  electrician: (
    <g className="art-float">
      <path
        d="M40 86c18 0 18-30 40-30s22 30 44 30"
        fill="none"
        stroke="var(--a-ink)"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <circle cx="80" cy="38" r="19" fill="var(--a-amber)" />
      <path
        d="M72 44l5-12 3 8 3-8 5 12"
        fill="none"
        stroke="var(--a-ink)"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="72" y="55" width="16" height="9" rx="2" fill="var(--a-ink)" />
      <path
        d="M80 10v-5M54 20l-4-4M106 20l4-4M46 40h-6M114 40h6"
        stroke="var(--a-amber)"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <rect x="116" y="80" width="18" height="12" rx="3" fill="var(--a-teal)" />
    </g>
  ),
  cleaning: (
    <g className="art-float">
      <rect x="62" y="48" width="34" height="46" rx="8" fill="var(--a-teal)" />
      <rect x="68" y="58" width="22" height="16" rx="3" fill="var(--a-paper)" opacity=".85" />
      <path d="M72 48V36h16l8-6v10H88v8" fill="var(--a-ink)" />
      <path
        d="M100 34h14M100 40h10"
        stroke="var(--a-ink)"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      {spark(118, 28, 7)}
      {spark(30, 54, 5)}
      {spark(120, 66, 4)}
      <circle cx="42" cy="80" r="7" fill="var(--a-paper)" stroke="var(--a-teal)" strokeWidth="2" />
      <circle cx="30" cy="92" r="4" fill="var(--a-paper)" stroke="var(--a-teal)" strokeWidth="2" />
    </g>
  ),
  plumber: (
    <g className="art-float">
      <path
        d="M30 80h44a14 14 0 0 0 14-14V34h26"
        fill="none"
        stroke="var(--a-ink)"
        strokeWidth="14"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M30 80h44a14 14 0 0 0 14-14V34h26"
        fill="none"
        stroke="var(--a-teal)"
        strokeWidth="7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="22" y="70" width="10" height="20" rx="2" fill="var(--a-ink)" />
      <rect x="112" y="24" width="10" height="20" rx="2" fill="var(--a-ink)" />
      <path
        className="art-drop"
        d="M128 62c6 9 9 14 9 19a9 9 0 0 1-18 0c0-5 3-10 9-19z"
        fill="var(--a-sky)"
      />
    </g>
  ),
  moving: (
    <g className="art-float">
      <rect x="34" y="62" width="48" height="36" rx="4" fill="var(--a-amber)" />
      <rect x="34" y="62" width="48" height="10" fill="var(--a-ink)" opacity=".18" />
      <path d="M58 62v36" stroke="var(--a-paper)" strokeWidth="5" />
      <rect x="70" y="36" width="42" height="30" rx="4" fill="var(--a-teal)" />
      <path d="M91 36v30" stroke="var(--a-paper)" strokeWidth="4" />
      <path
        d="M96 88h32m0 0l-8-8m8 8l-8 8"
        fill="none"
        stroke="var(--a-ink)"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </g>
  ),
  painter: (
    <g className="art-float">
      <rect x="38" y="26" width="64" height="24" rx="5" fill="var(--a-teal)" />
      <path
        d="M102 38h16a4 4 0 0 1 4 4v14a4 4 0 0 1-4 4H84v12"
        fill="none"
        stroke="var(--a-ink)"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="78" y="72" width="12" height="26" rx="4" fill="var(--a-ink)" />
      <path
        d="M30 104c20-8 40 6 70-2"
        fill="none"
        stroke="var(--a-rose)"
        strokeWidth="8"
        strokeLinecap="round"
      />
    </g>
  ),
  ac: (
    <g className="art-float">
      <rect
        x="24"
        y="30"
        width="112"
        height="38"
        rx="10"
        fill="var(--a-paper)"
        stroke="var(--a-ink)"
        strokeWidth="3"
      />
      <path d="M38 56h84" stroke="var(--a-ink)" strokeWidth="3" strokeLinecap="round" />
      <circle cx="118" cy="43" r="3" fill="var(--a-teal)" />
      <path
        className="art-wind"
        d="M44 80c10 0 10 6 20 6s10-6 20-6 10 6 20 6M52 94c8 0 8 5 16 5s8-5 16 5"
        fill="none"
        stroke="var(--a-sky)"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </g>
  ),
  tutor: (
    <g className="art-float">
      <path d="M24 44l56-22 56 22-56 22z" fill="var(--a-ink)" />
      <path d="M48 58v18c0 8 14 14 32 14s32-6 32-14V58l-32 12z" fill="var(--a-teal)" />
      <path d="M136 44v28" stroke="var(--a-amber)" strokeWidth="3" strokeLinecap="round" />
      <circle cx="136" cy="76" r="5" fill="var(--a-amber)" />
      {spark(30, 86, 5)}
    </g>
  ),
  photo: (
    <g className="art-float">
      <rect x="28" y="40" width="104" height="58" rx="10" fill="var(--a-ink)" />
      <path d="M56 40l6-10h36l6 10" fill="var(--a-ink)" />
      <circle cx="80" cy="69" r="21" fill="var(--a-paper)" />
      <circle cx="80" cy="69" r="14" fill="var(--a-teal)" />
      <circle cx="75" cy="64" r="4" fill="var(--a-paper)" opacity=".8" />
      <rect x="110" y="48" width="14" height="8" rx="2" fill="var(--a-amber)" />
      {spark(138, 28, 6)}
    </g>
  ),
  store: (
    <g className="art-float">
      <path d="M28 44l8-18h88l8 18z" fill="var(--a-ink)" />
      <path
        d="M28 44h104v6a13 13 0 0 1-26 0 13 13 0 0 1-26 0 13 13 0 0 1-26 0 13 13 0 0 1-26 0z"
        fill="var(--a-amber)"
      />
      <rect
        x="36"
        y="58"
        width="88"
        height="40"
        fill="var(--a-paper)"
        stroke="var(--a-ink)"
        strokeWidth="3"
      />
      <rect x="68" y="68" width="24" height="30" rx="2" fill="var(--a-teal)" />
      <rect x="42" y="66" width="18" height="14" rx="2" fill="var(--a-sky)" />
      <rect x="100" y="66" width="18" height="14" rx="2" fill="var(--a-sky)" />
    </g>
  ),
  event: (
    <g className="art-float">
      <path d="M28 28c30 14 74 14 104 0" fill="none" stroke="var(--a-ink)" strokeWidth="2.4" />
      <path d="M42 33l6 12 6-10M72 38l6 12 6-12M104 35l6 11 6-13" fill="var(--a-amber)" />
      <ellipse cx="48" cy="72" rx="13" ry="16" fill="var(--a-rose)" />
      <ellipse cx="80" cy="64" rx="13" ry="16" fill="var(--a-teal)" />
      <ellipse cx="112" cy="74" rx="13" ry="16" fill="var(--a-amber)" />
      <path
        d="M48 88c0 10 8 14 16 22M80 80c0 14-4 22-10 30M112 90c0 8-6 14-12 20"
        fill="none"
        stroke="var(--a-ink)"
        strokeWidth="2"
      />
    </g>
  ),
  delivery: (
    <g className="art-float">
      <circle cx="44" cy="84" r="14" fill="none" stroke="var(--a-ink)" strokeWidth="4" />
      <circle cx="118" cy="84" r="14" fill="none" stroke="var(--a-ink)" strokeWidth="4" />
      <path
        d="M44 84l22-30h30l22 30M66 54l-6-12h-12M96 54l-4-14h14"
        fill="none"
        stroke="var(--a-ink)"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="68" y="26" width="34" height="26" rx="4" fill="var(--a-amber)" />
      <path d="M85 26v26" stroke="var(--a-paper)" strokeWidth="4" />
    </g>
  ),
  office: (
    <g className="art-float">
      <rect x="40" y="30" width="80" height="48" rx="6" fill="var(--a-ink)" />
      <rect x="46" y="36" width="68" height="36" rx="3" fill="var(--a-sky)" />
      <path
        d="M54 62l12-12 10 8 14-16 14 14"
        fill="none"
        stroke="var(--a-paper)"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M28 86h104" stroke="var(--a-ink)" strokeWidth="5" strokeLinecap="round" />
      <rect x="118" y="62" width="14" height="22" rx="3" fill="var(--a-teal)" />
      <path d="M125 62c-8-4-8-14 0-18 8 4 8 14 0 18z" fill="var(--a-teal)" />
    </g>
  ),
  kitchen: (
    <g className="art-float">
      <path d="M36 58h88v16a22 22 0 0 1-22 22H58a22 22 0 0 1-22-22z" fill="var(--a-ink)" />
      <rect x="28" y="52" width="104" height="9" rx="4" fill="var(--a-teal)" />
      <path d="M24 66h12M124 66h12" stroke="var(--a-ink)" strokeWidth="5" strokeLinecap="round" />
      <path
        className="art-steam"
        d="M60 40c-6-8 6-10 0-18M80 40c-6-8 6-10 0-20M100 40c-6-8 6-10 0-18"
        fill="none"
        stroke="var(--a-sky)"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </g>
  ),
  carpenter: (
    <g className="art-float">
      <rect x="24" y="76" width="112" height="16" rx="3" fill="var(--a-amber)" />
      <path d="M24 84h112" stroke="var(--a-ink)" strokeWidth="1.5" opacity=".3" />
      <rect
        x="86"
        y="24"
        width="14"
        height="52"
        rx="3"
        transform="rotate(25 93 50)"
        fill="var(--a-ink)"
      />
      <rect
        x="72"
        y="20"
        width="40"
        height="18"
        rx="4"
        transform="rotate(25 92 29)"
        fill="var(--a-teal)"
      />
    </g>
  ),
  garden: (
    <g className="art-float">
      <path d="M50 70h60l-8 28H58z" fill="var(--a-amber)" />
      <rect x="46" y="62" width="68" height="10" rx="3" fill="var(--a-ink)" />
      <path d="M80 62V34" stroke="var(--a-teal)" strokeWidth="4" strokeLinecap="round" />
      <path
        d="M80 48c-18 0-22-14-20-22 14 0 22 8 20 22zM80 40c16 0 22-12 20-20-14 0-22 6-20 20z"
        fill="var(--a-teal)"
      />
      {spark(124, 34, 5)}
    </g>
  ),
};

export function Art({ name, className = "" }: { name: ArtKey; className?: string }) {
  return (
    <svg
      className={`art ${className}`}
      viewBox="0 0 160 110"
      role="img"
      aria-hidden="true"
      preserveAspectRatio="xMidYMid meet"
    >
      <circle cx="132" cy="16" r="34" fill="var(--a-wash)" />
      <circle cx="22" cy="96" r="30" fill="var(--a-wash)" opacity=".7" />
      {glyphs[name]}
    </svg>
  );
}

/** A small neighbourhood street scene for the welcome screen. */
export function NeighbourhoodScene({ className = "" }: { className?: string }) {
  return (
    <svg
      className={`art scene ${className}`}
      viewBox="0 0 480 300"
      role="img"
      aria-label="An illustrated street with a shop, a home and a delivery rider"
    >
      <rect width="480" height="300" fill="var(--a-sky-wash)" />
      <g className="scene-clouds" fill="#fff" opacity=".9">
        <ellipse cx="90" cy="54" rx="42" ry="13" />
        <ellipse cx="120" cy="46" rx="26" ry="12" />
        <ellipse cx="360" cy="78" rx="46" ry="13" />
        <ellipse cx="392" cy="68" rx="26" ry="11" />
      </g>
      <circle cx="402" cy="44" r="22" fill="var(--a-amber)" />
      <rect y="214" width="480" height="86" fill="var(--a-ink)" opacity=".92" />
      <path d="M0 258h480" stroke="#fff" strokeWidth="3" strokeDasharray="22 16" opacity=".5" />
      <g>
        <rect x="28" y="96" width="120" height="118" fill="var(--a-paper)" />
        <path d="M20 98l14-32h108l14 32z" fill="var(--a-teal)" />
        <rect x="42" y="124" width="36" height="46" rx="3" fill="var(--a-sky)" />
        <rect x="94" y="132" width="40" height="82" rx="3" fill="var(--a-ink)" />
        <circle cx="126" cy="176" r="3" fill="var(--a-amber)" />
      </g>
      <g>
        <rect x="176" y="62" width="104" height="152" fill="var(--a-amber)" opacity=".85" />
        <rect x="190" y="80" width="26" height="26" rx="2" fill="var(--a-paper)" />
        <rect x="240" y="80" width="26" height="26" rx="2" fill="var(--a-paper)" />
        <rect x="190" y="124" width="26" height="26" rx="2" fill="var(--a-paper)" />
        <rect x="240" y="124" width="26" height="26" rx="2" fill="var(--a-paper)" />
        <rect x="214" y="170" width="34" height="44" rx="2" fill="var(--a-ink)" />
      </g>
      <g>
        <path d="M308 214v-84l50-34 50 34v84z" fill="var(--a-rose)" opacity=".85" />
        <rect x="334" y="162" width="48" height="52" rx="3" fill="var(--a-paper)" />
        <path d="M358 162v52M334 188h48" stroke="var(--a-ink)" strokeWidth="2" />
      </g>
      <g className="scene-rider">
        <circle cx="64" cy="250" r="13" fill="none" stroke="#fff" strokeWidth="4" />
        <circle cx="118" cy="250" r="13" fill="none" stroke="#fff" strokeWidth="4" />
        <path
          d="M64 250l20-26h24l10 26M84 224l-4-12h-12"
          fill="none"
          stroke="#fff"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <rect x="86" y="198" width="28" height="22" rx="4" fill="var(--a-amber)" />
      </g>
      <g fill="var(--a-teal)">
        <circle cx="440" cy="190" r="22" />
        <rect x="436" y="190" width="8" height="30" fill="var(--a-ink)" />
      </g>
    </svg>
  );
}

export function EmptyArt() {
  return (
    <svg className="art empty-art" viewBox="0 0 160 110" aria-hidden="true">
      <circle cx="80" cy="56" r="44" fill="var(--a-wash)" />
      <g className="art-float">
        <circle
          cx="72"
          cy="50"
          r="22"
          fill="var(--a-paper)"
          stroke="var(--a-ink)"
          strokeWidth="4"
        />
        <path d="M89 67l22 22" stroke="var(--a-ink)" strokeWidth="7" strokeLinecap="round" />
        <path
          d="M62 50h20M72 40v20"
          stroke="var(--a-teal)"
          strokeWidth="3.5"
          strokeLinecap="round"
          opacity=".7"
        />
      </g>
      {spark(124, 26, 6)}
      {spark(30, 78, 4)}
    </svg>
  );
}
