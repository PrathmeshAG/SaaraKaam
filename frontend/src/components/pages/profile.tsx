import { apiEnabled } from "@/lib/api";
import { ResumeCard } from "./resume-card";
import { Link } from "@tanstack/react-router";
import { BadgeCheck, Check, ChevronRight, Gift, ShieldCheck, Sparkles } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { DemoNotice, PageFrame } from "@/components/sabkaam-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { nowIso, useDemoState } from "@/lib/demo-state";
import { CITY_NAMES, areasOf } from "@/lib/geo";
import { type Profile, REFERRAL_CODE, referralCodeOf } from "@/lib/store";

const ROLES = ["Looking for work", "Hiring people", "Booking local services", "Both"];
export const profileCompletion = (p: Profile) =>
  Math.round(
    ([
      p.name.trim().length >= 2,
      p.phone.length === 10,
      p.about.trim().length >= 20,
      p.skills.length > 0,
      Boolean(p.locality),
    ].filter(Boolean).length /
      5) *
      100,
  );

export function ProfilePage() {
  const { state, dispatch, businessFlowAccess } = useDemoState();
  const [form, setForm] = useState<Profile>(state.profile);
  const [skill, setSkill] = useState("");
  const [errors, setErrors] = useState<{ name?: string; about?: string; phone?: string }>({});
  const dirty = JSON.stringify(form) !== JSON.stringify(state.profile);
  const set = <K extends keyof Profile>(key: K, value: Profile[K]) =>
    setForm((current) => ({ ...current, [key]: value }));
  const completion = profileCompletion(state.profile);
  // The name is the one on the worker's government ID. Once the ID is on file, the name is locked everywhere.
  const nameLocked = Boolean(state.verification);

  const addSkill = () => {
    const value = skill.trim();
    if (value && !form.skills.includes(value) && form.skills.length < 8)
      set("skills", [...form.skills, value]);
    setSkill("");
  };
  const save = (event: React.FormEvent) => {
    event.preventDefault();
    const found: typeof errors = {};
    if (form.name.trim().length < 2) found.name = "Enter your name (at least 2 characters).";
    if (form.phone && !/^[6-9]\d{9}$/.test(form.phone))
      found.phone = "Enter a 10-digit mobile number starting with 6, 7, 8 or 9.";
    if (form.about.length > 300) found.about = "Keep this under 300 characters.";
    setErrors(found);
    if (Object.keys(found).length) return;
    dispatch({
      type: "updateProfile",
      patch: { ...form, name: nameLocked ? state.profile.name : form.name.trim() },
    });
    toast.success("Profile saved");
  };

  return (
    <PageFrame
      eyebrow="Your profile"
      title="A little about you."
      description="Keep your details up to date and make it easy to find the right fit."
    >
      <DemoNotice live={null}>
        This sample profile is not verified. No real identity checks have taken place.
      </DemoNotice>
      <div className="profile-layout">
        <form className="profile-main-panel" onSubmit={save} noValidate>
          <div className="profile-main-top">
            <span className="profile-avatar large">{form.name.charAt(0) || "A"}</span>
            <div>
              <span className="eyebrow">{apiEnabled ? "Your profile" : "Demo profile"}</span>
              <h2>{state.profile.name}</h2>
              <p>
                {state.profile.locality}, {state.profile.city}
              </p>
            </div>
            <Button type="submit" disabled={!dirty}>
              {dirty ? (
                "Save changes"
              ) : (
                <>
                  <Check size={15} /> Saved
                </>
              )}
            </Button>
          </div>
          <div className="completion" aria-label={`Profile ${completion}% complete`}>
            <div className="completion-bar">
              <span style={{ width: `${completion}%` }} />
            </div>
            <small>{completion}% complete</small>
          </div>
          <div className="profile-form-grid">
            <label>
              <span>Your name</span>
              <Input
                value={form.name}
                onChange={(event) => set("name", event.target.value)}
                aria-invalid={Boolean(errors.name)}
                readOnly={nameLocked}
                className={nameLocked ? "bg-muted" : undefined}
              />
              {nameLocked && (
                <em className="text-xs text-muted-foreground">
                  Your name is linked to your government ID and cannot be changed here. To change it,{" "}
                  <Link to="/support" className="underline">
                    contact support
                  </Link>
                  .
                </em>
              )}
              {errors.name && (
                <em className="form-error" role="alert">
                  {errors.name}
                </em>
              )}
            </label>
            {state.profile.email && (
              <label>
                <span>Email</span>
                <Input value={state.profile.email} readOnly aria-readonly="true" />
              </label>
            )}
            <label>
              <span>Mobile number (optional)</span>
              <Input
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                maxLength={10}
                placeholder="10 digits, shown to a worker only after you book"
                value={form.phone}
                onChange={(event) =>
                  set("phone", event.target.value.replace(/\D/g, "").slice(0, 10))
                }
                aria-invalid={Boolean(errors.phone)}
              />
              {errors.phone && (
                <em className="form-error" role="alert">
                  {errors.phone}
                </em>
              )}
            </label>
            {businessFlowAccess && (
            <label>
              <span>Your preference</span>
              <select
                className="full-select"
                value={form.role}
                onChange={(event) => set("role", event.target.value)}
              >
                {ROLES.map((role) => (
                  <option key={role}>{role}</option>
                ))}
              </select>
            </label>
            )}
            <label>
              <span>City</span>
              <input
                className="full-select"
                value={form.city}
                onChange={(event) => {
                  set("city", event.target.value);
                  set("locality", areasOf(event.target.value)[0] ?? "");
                }}
                list="sk-city-list"
                autoComplete="off"
              />
            </label>
            <label>
              <span>Area</span>
              <input
                className="full-select"
                value={form.locality}
                onChange={(event) => set("locality", event.target.value)}
                list="sk-area-list"
                autoComplete="off"
              />
            </label>
            <label className="profile-wide">
              <span>About you</span>
              <Textarea
                rows={3}
                value={form.about}
                onChange={(event) => set("about", event.target.value)}
                placeholder="A little about your experience and what you’re looking for."
                aria-invalid={Boolean(errors.about)}
              />
              <small className="char-count">{form.about.length}/300</small>
              {errors.about && (
                <em className="form-error" role="alert">
                  {errors.about}
                </em>
              )}
            </label>
            <div className="profile-wide skills-editor">
              <span>Skills you enjoy using</span>
              <div className="skill-row">
                {form.skills.map((s) => (
                  <button
                    type="button"
                    key={s}
                    className="skill-chip removable"
                    onClick={() =>
                      set(
                        "skills",
                        form.skills.filter((item) => item !== s),
                      )
                    }
                    aria-label={`Remove ${s}`}
                  >
                    {s} ×
                  </button>
                ))}
              </div>
              <div className="skill-add">
                <Input
                  aria-label="Add a skill"
                  value={skill}
                  placeholder="Add a skill, then press Enter"
                  maxLength={30}
                  onChange={(event) => setSkill(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      addSkill();
                    }
                  }}
                />
                <Button type="button" variant="outline" onClick={addSkill}>
                  Add
                </Button>
              </div>
            </div>
          </div>
          <div className="profile-section-separator" />
          <h3>Profile signals</h3>
          <p className="profile-section-sub">
            Illustrative only. No real verification has taken place.
          </p>
          <div className="verification-list">
            <span>
              <span className={`verification-symbol ${state.profile.phone ? "" : "muted"}`}>
                <Check size={13} />
              </span>
              Phone number <small>{state.profile.phone ? "Added" : "Not added"}</small>
            </span>
            <span>
              <span className="verification-symbol muted">
                <ShieldCheck size={13} />
              </span>
              Identity <small>Not verified</small>
            </span>
            <span>
              <span className="verification-symbol muted">
                <BadgeCheck size={13} />
              </span>
              Qualifications <small>Not verified</small>
            </span>
          </div>
        </form>
        <aside className="profile-side">
          <span className="profile-side-icon">
            <Sparkles size={20} />
          </span>
          <h3>Your next opportunity starts with you.</h3>
          <p>
            {businessFlowAccess
              ? "Add the skills you enjoy using, and help local businesses find a great fit."
              : "Add the skills and experience you want customers to see."}
          </p>
          {businessFlowAccess && (
            <Button asChild variant="outline">
              <Link to="/jobs">Explore opportunities</Link>
            </Button>
          )}
          <ResumeCard />
          <ReferralCard businessFlowAccess={businessFlowAccess} />
          <div className="profile-side-links">
            <Link to="/settings">
              Profile settings <ChevronRight size={15} />
            </Link>
            {businessFlowAccess && (
              <Link to="/business">
                Business workspace <ChevronRight size={15} />
              </Link>
            )}
            <Link to="/support">
              Get help <ChevronRight size={15} />
            </Link>
          </div>
        </aside>
      </div>
    </PageFrame>
  );
}

/** Invite code, credit balance and "use a friend's code". Credit comes off the platform charge on the next booking. */
function ReferralCard({ businessFlowAccess }: { businessFlowAccess: boolean }) {
  const { state, dispatch } = useDemoState();
  const [friend, setFriend] = useState("");
  const code = referralCodeOf(state.profile);
  const credit = state.adminSettings.referralCredit;
  const text = `Join me on SaaraKaam: ${businessFlowAccess ? "find local workers and jobs near you" : "find trusted local workers near you"}. Use my code ${code} and get ₹${credit} off your first booking.`;
  return (
    <div className="referral-card rounded-xl border border-border bg-card p-3 text-left text-sm">
      <h3 className="flex items-center gap-1.5 font-semibold">
        <Gift size={15} /> Invite and earn ₹{credit}
      </h3>
      <p className="mt-1 text-xs text-muted-foreground">
        You and your friend each get ₹{credit} off the platform charge on your next booking.
      </p>
      <p className="mt-2">
        Your code: <strong className="tracking-wider">{code}</strong>
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button asChild size="sm" variant="outline">
          <a
            href={`https://wa.me/?text=${encodeURIComponent(text)}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            Share on WhatsApp
          </a>
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text);
              toast.success("Invite copied");
            } catch {
              toast("Copy it from the WhatsApp button instead");
            }
          }}
        >
          Copy
        </Button>
      </div>
      <p className="mt-3 text-xs">
        Credit now: <strong>₹{state.referral.credit}</strong> · friends joined:{" "}
        {state.referral.invited.length}
      </p>
      {!state.referral.appliedCode && (
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const c = friend.trim().toUpperCase();
            if (!REFERRAL_CODE.test(c) || c === code) {
              toast.error("That code does not look right");
              return;
            }
            dispatch({ type: "applyReferralCode", code: c, at: nowIso() });
            setFriend("");
            toast.success(`₹${credit} credit added`);
          }}
        >
          <Input
            aria-label="A friend's code"
            placeholder="Friend's code"
            value={friend}
            maxLength={8}
            onChange={(e) => setFriend(e.target.value.toUpperCase())}
          />
          <Button type="submit" size="sm">
            Use
          </Button>
        </form>
      )}
      {!apiEnabled && (
        <details className="mt-3 text-xs">
          <summary className="cursor-pointer text-muted-foreground">Demo: a friend joins</summary>
          <Button
            className="mt-1"
            size="sm"
            variant="outline"
            onClick={() =>
              dispatch({ type: "demoReferralJoin", name: "Sample friend", at: nowIso() })
            }
          >
            Simulate a friend joining
          </Button>
        </details>
      )}
    </div>
  );
}
