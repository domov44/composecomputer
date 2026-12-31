/** Width of the drawing of a pot. Its front goes from `FRONT.left` to `FRONT.right`, and from `FRONT.top` to its floor. */
export const POT = 320;
export const FRONT = { left: 6, right: 252, top: 40 };
/* How far the back is, to the right and up. */
const DEEP = { x: 32, y: -30 };

/** The threads of a net in a rectangle, both ways. */
export function threads(left: number, top: number, right: number, bottom: number, step: number) {
  let path = "";
  const tall = bottom - top;
  for (let x = left - tall + step / 2; x < right; x += step) {
    const from = Math.max(x, left), to = Math.min(x + tall, right);
    path += `M${from} ${bottom - (from - x)}L${to} ${bottom - (to - x)}M${from} ${top + (from - x)}L${to} ${top + (to - x)}`;
  }
  return path;
}

/** A fish pot with the light of a graphics card in it. `floor` is the height of its floor in the drawing. */
export function Pot({ floor, className, door = true }: { floor: number; className?: string; /** The way in for the fish. */ door?: boolean }) {
  const { left, right, top } = FRONT, { x, y } = DEEP, middle = (top + floor) / 2 - 14, mouth = right + x / 2 + 4;
  return (
    <svg className={className} viewBox={`0 0 ${POT} ${floor + 10}`} data-floor={floor} fill="none" strokeLinejoin="round" aria-hidden>
      <path fill="#08202e" fillOpacity="0.55" d={`M${left} ${top}l${x} ${y}H${right + x}V${floor + y}L${right} ${floor}H${left}Z`} />
      <path stroke="#7fa9b5" strokeOpacity="0.28" d={threads(left + x, top + y, right + x, floor + y, 22)} />
      <path stroke="#8a6238" strokeWidth="5" d={`M${left + x} ${top + y}H${right + x}V${floor + y}H${left + x}ZM${left + x} ${floor + y}L${left} ${floor}`} />
      {/* the slats of the floor */}
      <path fill="#a97a47" d={`M${left} ${floor}l${x} ${y}H${right + x}L${right} ${floor}Z`} />
      <path stroke="#7a5530" strokeWidth="2.5" d={[0.25, 0.5, 0.75].map((at) => `M${left + x * at} ${floor + y * at}H${right + x * at}`).join("")} />
      {door && (
        <>
          <ellipse cx={mouth} cy={middle} rx="12" ry="36" fill="#051824" stroke="#e0b271" strokeWidth="5" />
          <path stroke="#c99a5e" strokeOpacity="0.8" d={`M${mouth} ${middle - 36}L${mouth - 36} ${middle - 18}M${mouth} ${middle + 36}L${mouth - 36} ${middle + 18}M${mouth - 12} ${middle}H${mouth - 40}`} />
          <ellipse cx={mouth - 38} cy={middle} rx="6" ry="18" stroke="#c99a5e" strokeWidth="3" />
        </>
      )}
      <path stroke="#9fc6cf" strokeOpacity="0.3" d={threads(left, top, right, floor, 22)} />
      <path stroke="#c08d52" strokeWidth="7" d={`M${left} ${top}H${right}V${floor}H${left}ZM${left} ${top}l${x} ${y}M${right} ${top}l${x} ${y}M${right} ${floor}l${x} ${y}`} />
      <path stroke="#e6bd82" strokeWidth="2" d={`M${left} ${top - 2}H${right}M${left - 2} ${top}V${floor}`} />
    </svg>
  );
}

/** A net like a tunnel, held open by hoops. It takes the size of its box. */
export function Tunnel({ hoops, color }: { hoops: number; color: string }) {
  const at = (index: number) => 1.5 + (index * 97) / (hoops - 1);
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" fill="none" aria-hidden>
      <path fill="#08202e" fillOpacity="0.6" d="M1.5 4H98.5V96H1.5Z" />
      <g stroke={color} strokeOpacity="0.3">
        {Array.from({ length: hoops * 4 }, (_, index) => {
          const left = 1.5 + (index * 97) / (hoops * 4), right = left + 97 / (hoops * 4);
          return <path key={index} vectorEffect="non-scaling-stroke" d={`M${left} 4L${right} 27 ${left} 50 ${right} 73 ${left} 96M${right} 4L${left} 27 ${right} 50 ${left} 73 ${right} 96`} />;
        })}
      </g>
      <path stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" d="M1.5 4H98.5M1.5 96H98.5" />
      {Array.from({ length: hoops }, (_, index) => (
        <ellipse key={index} cx={at(index)} cy="50" rx="0.9" ry="48" stroke="#c08d52" strokeWidth="4" vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  );
}
