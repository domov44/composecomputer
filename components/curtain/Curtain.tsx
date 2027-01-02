"use client";

import { useRouter } from "next/navigation";
import { createContext, startTransition, useCallback, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode, type TransitionEvent } from "react";
import styles from "./Curtain.module.css";

const Open = createContext<(href: string) => void>(() => {});

/** Goes to another page of the site behind the curtain, like its links do. */
export const useCurtain = () => useContext(Open);

/** Three panels fall over the page when the visitor leaves it, and rise once the next one is there. */
export default function Curtain({ drawings, children }: { drawings: ReactNode[]; children: ReactNode }) {
  const router = useRouter();
  const [closed, setClosed] = useState(false);
  const next = useRef<string | null>(null);

  const open = useCallback((href: string) => {
    if (next.current) return;
    next.current = href;
    /* the page loads while the curtain falls */
    router.prefetch(href, { kind: "full" });
    setClosed(true);
  }, [router]);

  useEffect(() => {
    /* before the `<Link>`, which leaves alone a click that is already handled, but after the window, where the
       configurator cancels the click that ends a drag */
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      if (!(link instanceof HTMLAnchorElement) || !link.href || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
      const { origin, pathname, search, hash } = new URL(link.href);
      if (origin !== window.location.origin || pathname === window.location.pathname || pathname.startsWith("/api/")) return;
      event.preventDefault();
      open(pathname + search + hash);
    };
    document.addEventListener("click", onClick, { capture: true });
    return () => document.removeEventListener("click", onClick, { capture: true });
  }, [open]);

  function onFallen(event: TransitionEvent) {
    const href = next.current;
    if (!href || event.propertyName !== "transform" || event.target !== event.currentTarget.lastElementChild) return;
    next.current = null;
    /* in the same transition, so the curtain rises with the next page and not before */
    startTransition(() => {
      router.push(href);
      setClosed(false);
    });
  }

  return (
    <Open value={open}>
      {children}
      <div className={styles.curtain} data-closed={closed || undefined} onTransitionEnd={onFallen} aria-hidden>
        {drawings.map((drawing, index) => <div key={index} style={{ "--index": index } as CSSProperties}>{drawing}</div>)}
      </div>
    </Open>
  );
}
