// App-open splash. The first frame matches the installed app's system splash (white, logo centred),
// then the logo travels to a home as a pin (a worker arriving) and flies into the header.
import { useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { BrandSymbol } from "@/components/brand";

/** Runs in <head> before the first paint: plays in browser and installed app; skips repeat loads, inner pages and test browsers. */
export const splashBootScript = `try{if(location.pathname!=="/"||navigator.webdriver||sessionStorage.getItem("sk-splash")||matchMedia("(prefers-reduced-motion: reduce)").matches)document.documentElement.classList.add("no-splash");else sessionStorage.setItem("sk-splash","1")}catch(e){document.documentElement.classList.add("no-splash")}`;

const SPLASH_DONE = "saarakaam:splash-done";

/** Runs `next` now, or once the splash has finished, so permission popups never cover it. Returns a cancel. */
export function afterSplash(next: () => void) {
  if (
    !document.querySelector(".splash") ||
    document.documentElement.classList.contains("no-splash")
  ) {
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
    if (
      !root ||
      !mark ||
      document.documentElement.classList.contains("no-splash") ||
      !mark.animate
    ) {
      setShow(false);
      return;
    }
    let cancelled = false;
    const fly = () => {
      if (cancelled) return;
      const timing: KeyframeAnimationOptions = {
        duration: 600,
        easing: "cubic-bezier(.76,0,.18,1)",
        fill: "forwards",
      };
      root.querySelector(".splash-bg")?.animate([{ opacity: 1 }, { opacity: 0 }], timing);
      // Moves one splash part onto its twin in the header; fades it if the header hides that part.
      const land = (el: HTMLElement, selector: string) => {
        const to = document.querySelector(selector)?.getBoundingClientRect();
        const from = el.getBoundingClientRect();
        if (!to?.width)
          return el.animate([{ opacity: 1 }, { opacity: 0 }], { ...timing, duration: 300 });
        const x = to.left + to.width / 2 - (from.left + from.width / 2);
        const y = to.top + to.height / 2 - (from.top + from.height / 2);
        return el.animate(
          [
            { transform: "none" },
            { transform: `translate(${x}px, ${y}px) scale(${to.height / from.height})` },
          ],
          timing,
        );
      };
      land(mark, ".v2-logo .brand-svg").onfinish = () => setShow(false);
    };
    // Fly once the opening animation is over, even if the app loaded late.
    const intro = mark.querySelector(".splash-pop")?.getAnimations()[0];
    if (intro) void intro.finished.then(fly, () => {});
    else fly();
    return () => {
      cancelled = true;
    };
  }, [show]);

  if (!show) return null;
  return (
    <div ref={box} className="splash" aria-hidden="true">
      <div className="splash-bg" />
      <svg className="splash-road" viewBox="0 0 240 100">
        <path className="splash-way" d="M30 80H190" pathLength="100" />
        <g transform="translate(192 56)">
          <path d="M3 11 12 3l9 8v10H3z M9 21v-7h6v7" />
        </g>
        <g className="splash-tick">
          <circle cx="220" cy="54" r="10" />
          <path d="m215 54 4 4 7-8" />
        </g>
      </svg>
      <div ref={logo} className="splash-logo">
        <div className="splash-pop">
          <BrandSymbol size={112} />
        </div>
      </div>
    </div>
  );
}
