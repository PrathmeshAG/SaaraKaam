import { describe, expect, it } from "vitest";
import { allowedType, keysInListing, MEDIA_TYPES, publicUrl, unusedMedia } from "../src/media.js";

const base = Date.UTC(2026, 10, 28, 12, 0, 0);
const keyAt = (kind: string, msAgo: number, rand: string) => `u/user1/${kind}-${(base - msAgo).toString(36)}-${rand}.jpg`;

describe("media upload and legacy retention", () => {
  it("accepts image uploads only; voice uploads are no longer enabled", () => {
    expect(MEDIA_TYPES.some((type) => type.startsWith("audio/"))).toBe(false);
    expect(allowedType("photo", "audio/mpeg")).toBe(false);
    expect(allowedType("photo", "image/jpeg")).toBe(true);
  });
  it("reads the file names out of a storage listing", () => {
    const xml = "<ListBucketResult><Contents><Key>u/user1/photo-a-b.jpg</Key></Contents><Contents><Key>u/user1/work-c-d.png</Key></Contents></ListBucketResult>";
    expect(keysInListing(xml)).toEqual(["u/user1/photo-a-b.jpg", "u/user1/work-c-d.png"]);
  });

  it("removes a replaced photo and an upload that was never saved, and keeps what the profile uses", () => {
    const current = keyAt("photo", 3 * 3600_000, "AAAA");
    const replaced = keyAt("photo", 5 * 3600_000, "BBBB");
    const neverSaved = keyAt("work", 2 * 3600_000, "CCCC");
    const keep = new Set([publicUrl(current)]);
    expect(unusedMedia([current, replaced, neverSaved], keep, base).sort()).toEqual([neverSaved, replaced].sort());
  });

  it("leaves a file uploaded a minute ago alone: its save may still be on the way", () => {
    const fresh = keyAt("photo", 60_000, "DDDD");
    expect(unusedMedia([fresh], new Set(), base)).toEqual([]);
  });

  it("never auto-deletes legacy voice recordings", () => {
    const legacyVoice = `u/user1/voice-${base.toString(36)}-INTRO.mp3`;
    expect(unusedMedia([legacyVoice], new Set(), base + 86_400_000)).toEqual([]);
  });

  it("never touches a file that is not named like ours", () => {
    expect(unusedMedia(["u/user1/notes.txt", "other/photo-a-b.jpg"], new Set(), base)).toEqual([]);
  });
});
