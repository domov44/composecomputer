import * as T from "three";

/**
 * Ties the page to the model. `data-at` puts an element on a part, such as "cpu", or on one slot, such as "ram:3".
 * `data-lead` is the line between the part of the current step and the note about it, `data-note`.
 */
export function createMarks(root: HTMLElement, canvas: HTMLCanvasElement) {
  const spot = new T.Vector3();
  let marks: HTMLElement[] = [], leads: SVGPathElement[] = [];
  let note = { left: 0, top: 0, width: 0, height: 0 };

  const at = (step: string) => marks.find((mark) => mark.dataset.at === step);

  return {
    /** Show the name of the part under the pointer. */
    point(step: string | null) {
      for (const mark of marks) mark.toggleAttribute("data-hover", mark.dataset.at === step);
    },
    /** A part just went in. */
    land(step: string) {
      at(step)?.animate(
        [{ boxShadow: "0 0 0 0 rgba(255, 255, 255, 0.95)" }, { boxShadow: "0 0 0 44px rgba(255, 255, 255, 0)" }],
        { duration: 700, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
      );
    },
    /** Read the page again after it changed, and measure the note once instead of at each frame. */
    sync() {
      marks = [...root.querySelectorAll<HTMLElement>("[data-at]")];
      leads = [...root.querySelectorAll<SVGPathElement>("[data-lead]")];
      const card = root.querySelector<HTMLElement>("[data-note]");
      note = { left: 0, top: 0, width: 0, height: 0 };
      if (!card) return;
      const view = canvas.getBoundingClientRect(), { left, top, width, height } = card.getBoundingClientRect();
      note = { left: left - view.left, top: top - view.top, width, height };
    },
    /** `covered` is the room taken by the interface on each side, where no mark can be seen. */
    place({ camera, focus, covered, locate }: {
      camera: T.Camera;
      focus: string | null;
      covered: { left: number; right: number; top: number; bottom: number };
      locate: (at: string, to: T.Vector3) => boolean;
    }) {
      const { clientWidth: width, clientHeight: height } = canvas, { left, right, top, bottom } = covered;
      const project = (at: string) => {
        if (!locate(at, spot)) return false;
        spot.project(camera);
        spot.set((spot.x + 1) / 2 * width, (1 - spot.y) / 2 * height, spot.z);
        return spot.z < 1 && spot.x > left && spot.x < width - right && spot.y > Math.max(top, 64) && spot.y < height - bottom;
      };
      for (const mark of marks) {
        const seen = project(mark.dataset.at!);
        mark.toggleAttribute("data-seen", seen);
        if (!seen) continue;
        mark.style.translate = `${spot.x.toFixed(1)}px ${spot.y.toFixed(1)}px`;
        const name = mark.firstElementChild;
        if (name && mark.matches("[data-hover], [data-in], :hover")) mark.toggleAttribute("data-flip", spot.x + 30 + name.clientWidth > width - right);
      }
      const led = note.width > 0 && focus !== null && project(focus);
      let path = "";
      if (led) {
        /* the note is beside the model on wide screens, and under it on small ones */
        const beside = note.left > spot.x;
        const x = beside ? note.left : T.MathUtils.clamp(spot.x, note.left + 24, note.left + note.width - 24);
        const y = beside ? T.MathUtils.clamp(spot.y, note.top + 24, note.top + note.height - 24) : note.top;
        const elbow = beside ? `L${Math.max(spot.x + 12, x - 56)} ${y}` : "";
        path = `M${spot.x} ${spot.y}${elbow}L${x} ${y}`;
      }
      for (const lead of leads) lead.setAttribute("d", path);
    },
  };
}
