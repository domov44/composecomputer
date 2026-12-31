/** The top of the lighthouse of the hero, on a graphics card. `createWater` draws its light, with the same numbers. */
export default function Lantern({ className, power, reach, halo, oneWay }: { className: string; power: number; reach?: number; halo: number; oneWay?: boolean }) {
  return (
    <svg className={className} viewBox="0 0 40 46" data-lamp={power} data-reach={reach} data-halo={halo} data-one-way={oneWay || undefined} aria-hidden>
      <path fill="#e2553a" d="M20 0 36 17H4Z" /><path fill="#b53d28" d="M20 0 36 17H22Z" />
      <path fill="#fff3cf" d="M9 17H31V38H9Z" /><path fill="#ffd98a" d="M22 17H31V38H22Z" />
      <path stroke="#33404a" strokeWidth="2" d="M9 17V38M20 17V38M31 17V38" /><path fill="#f4f1ea" d="M4 38H36V44H4Z" />
    </svg>
  );
}
