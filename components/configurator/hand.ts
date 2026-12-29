/** Pixels before a press becomes a drag. */
const SLACK = 8;

/**
 * Lets the visitor carry a part from the shelf. A card is `[data-part]`, and its value is the part. On touch screens the
 * shelf needs `touch-action: pan-x`: sideways it scrolls, up it lifts the part.
 */
export function watchHand(root: HTMLElement, signal: AbortSignal, { lift, move, drop }: {
  /** Returns false when the part has to stay on the shelf. */
  lift: (card: HTMLElement, x: number, y: number) => boolean;
  move: (x: number, y: number) => void;
  /** `inside` is false when the browser took the gesture back. */
  drop: (card: HTMLElement, x: number, y: number, inside: boolean) => void;
}) {
  let press: { card: HTMLElement; pointer: number; x: number; y: number; held: boolean } | null = null;

  root.addEventListener("pointerdown", (event) => {
    const card = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-part]") : null;
    if (card && event.button === 0 && !press) press = { card, pointer: event.pointerId, x: event.clientX, y: event.clientY, held: false };
  }, { signal });

  addEventListener("pointermove", (event) => {
    if (press?.pointer !== event.pointerId) return;
    if (!press.held) {
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < SLACK) return;
      if (!lift(press.card, press.x, press.y)) { press = null; return; }
      press.held = true;
      press.card.dataset.held = "";
      press.card.setPointerCapture(event.pointerId);
    }
    move(event.clientX, event.clientY);
  }, { signal });

  const end = (event: PointerEvent) => {
    if (press?.pointer !== event.pointerId) return;
    const { card, held } = press;
    press = null;
    if (!held) return;
    delete card.dataset.held;
    /* letting go also clicks the card, which would choose the part */
    const click = new AbortController();
    addEventListener("click", (late) => { late.preventDefault(); late.stopPropagation(); }, { capture: true, signal: click.signal });
    setTimeout(() => click.abort());
    drop(card, event.clientX, event.clientY, event.type === "pointerup");
  };
  addEventListener("pointerup", end, { signal });
  addEventListener("pointercancel", end, { signal });
}
