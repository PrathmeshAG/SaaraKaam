import { Instagram, Youtube } from "lucide-react";

export const SOCIAL_LINKS = {
  instagram: "https://www.instagram.com/saarakaam.in",
  youtube: "https://www.youtube.com/@saarakaam",
} as const;

/** SaaraKaam on Instagram and YouTube. Used in the footer and on the legal pages. */
export function SocialLinks({ label = true }: { label?: boolean }) {
  return (
    <div className="social-links" aria-label="SaaraKaam on social media">
      <a href={SOCIAL_LINKS.instagram} target="_blank" rel="noopener noreferrer" aria-label="SaaraKaam on Instagram (@saarakaam.in)">
        <Instagram size={18} aria-hidden="true" />
        {label && <span>@saarakaam.in</span>}
      </a>
      <a href={SOCIAL_LINKS.youtube} target="_blank" rel="noopener noreferrer" aria-label="SaaraKaam on YouTube (@saarakaam)">
        <Youtube size={18} aria-hidden="true" />
        {label && <span>YouTube</span>}
      </a>
    </div>
  );
}
