// First-open splash: the logo appears on a white screen, then flies to its place in the header.
import { useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { BrandSymbol } from "@/components/brand";

/** Runs in <head> before the first paint: installed apps already have their own splash; also skips repeat loads, inner pages and test browsers. */
export const splashBootScript = `try{if(location.pathname!=="/"||navigator.webdriver||matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches||document.referrer.startsWith("android-app:")||sessionStorage.getItem("sk-splash")||matchMedia("(prefers-reduced-motion: reduce)").matches)document.documentElement.classList.add("no-splash");else sessionStorage.setItem("sk-splash","1")}catch(e){document.documentElement.classList.add("no-splash")}`;

const SPLASH_DONE = "saarakaam:splash-done";

/** Runs `next` now, or once the splash has finished, so permission popups never cover it. Returns a cancel. */
export function afterSplash(next: () => void) {
  if (!document.querySelector(".splash") || document.documentElement.classList.contains("no-splash")) {
    next();
    return () => {};
  }
  let timer = 0;
  const cancel = () => {
    window.clearTimeout(timer);
    window.removeEventListener(SPLASH_DONE, run);
  };
  const run = () => {
    cancel();
    next();
  };
  window.addEventListener(SPLASH_DONE, run);
  timer = window.setTimeout(run, 5000);
  return cancel;
}

export function SplashScreen() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [show, setShow] = useState(pathname === "/");
  const box = useRef<HTMLDivElement>(null);
  const logo = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!show) {
      window.dispatchEvent(new Event(SPLASH_DONE));
      return;
    }
    const root = box.current;
    const mark = logo.current;
    if (!root || !mark || document.documentElement.classList.contains("no-splash") || !mark.animate) {
      setShow(false);
      return;
    }
    // Hold the logo in the middle for a moment, then move it onto the header logo.
    const timer = window.setTimeout(() => {
      const to = document.querySelector(".v2-logo .brand-svg")?.getBoundingClientRect();
      const from = mark.getBoundingClientRect();
      const timing: KeyframeAnimationOptions = { duration: 650, easing: "cubic-bezier(.7,0,.2,1)", fill: "forwards" };
      root.querySelectorAll(".splash-ring").forEach((ring) => ring.remove());
      root.querySelector(".splash-bg")?.animate([{ opacity: 1 }, { opacity: 0 }], timing);
      const move = to?.width
        ? [
            { transform: "none" },
            {
              transform: `translate(${to.left + to.width / 2 - (from.left + from.width / 2)}px, ${to.top + to.height / 2 - (from.top + from.height / 2)}px) scale(${to.width / from.width})`,
            },
          ]
        : [{ opacity: 1 }, { opacity: 0 }];
      mark.animate(move, timing).onfinish = () => setShow(false);
    }, 1700);
    return () => window.clearTimeout(timer);
  }, [show]);

  if (!show) return null;
  return (
    <div ref={box} className="splash" aria-hidden="true">
      <div className="splash-bg" />
      <div ref={logo} className="splash-logo">
        <span className="splash-ring" />
        <span className="splash-ring is-two" />
        <div className="splash-pop">
          <BrandSymbol size={104} />
        </div>
      </div>
    </div>
  );
}
