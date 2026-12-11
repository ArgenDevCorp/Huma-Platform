import { useLocation } from "@tanstack/react-router";
import { useEffect } from "react";

/**
 * Scrolls to the URL anchor once its element exists: sections render after their queries, so
 * the router's own hash scroll runs too early. Content loading above the anchor can still push
 * it down, so it follows the element for a moment unless the user scrolls first.
 */
export function useScrollToHash() {
  const { hash, pathname } = useLocation({
    select: (l) => ({ hash: l.hash, pathname: l.pathname }),
  });
  useEffect(() => {
    if (!hash || typeof window === "undefined") return;
    const id = decodeURIComponent(hash.replace(/^#/, ""));
    const startedAt = Date.now();
    let foundAt = 0;
    const scroll = () => {
      const el = document.getElementById(id);
      if (!el) return;
      foundAt ||= Date.now();
      // 96px = scroll-mt-24: scroll again only when content above moved the element.
      if (Math.abs(el.getBoundingClientRect().top - 96) > 4) el.scrollIntoView({ block: "start" });
    };
    const stop = () => {
      window.clearInterval(timer);
      for (const type of USER_SCROLL) window.removeEventListener(type, stop);
    };
    // Up to 8 s for the section to appear, then 1.5 s following it.
    const timer = window.setInterval(() => {
      scroll();
      const now = Date.now();
      if (foundAt ? now - foundAt > 1500 : now - startedAt > 8000) stop();
    }, 150);
    for (const type of USER_SCROLL) window.addEventListener(type, stop, { passive: true });
    scroll();
    return stop;
  }, [hash, pathname]);
}

const USER_SCROLL = ["wheel", "touchstart", "keydown", "mousedown"] as const;
