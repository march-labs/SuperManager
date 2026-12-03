import { useId } from "react";

const SPARK =
  "M32 20.5c1.2 6.6 4.9 10.3 11.5 11.5-6.6 1.2-10.3 4.9-11.5 11.5-1.2-6.6-4.9-10.3-11.5-11.5 6.6-1.2 10.3-4.9 11.5-11.5Z";

/** Símbolo: balón cuyas costuras se cruzan en una chispa de cuatro puntas (la IA). */
export function LogoMark({ size = 30 }: { size?: number }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id={`g${id}`} x1="10" y1="6" x2="54" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#ffb066" />
          <stop offset=".55" stopColor="#ff7a1a" />
          <stop offset="1" stopColor="#e2540a" />
        </linearGradient>
        <mask id={`m${id}`}>
          <rect width="64" height="64" fill="#fff" />
          <path d={SPARK} fill="#000" />
        </mask>
      </defs>
      <circle cx="32" cy="32" r="28" fill={`url(#g${id})`} mask={`url(#m${id})`} />
      <g fill="none" stroke="#120a04" strokeWidth="2.6" strokeLinecap="round" mask={`url(#m${id})`} opacity=".9">
        <path d="M32 4v13M32 47v13M4 32h13M47 32h13" />
        <path d="M13.5 11.5c6.5 6 9.6 13 9.6 20.5s-3.1 14.5-9.6 20.5M50.5 11.5c-6.5 6-9.6 13-9.6 20.5s3.1 14.5 9.6 20.5" />
      </g>
      <path d={SPARK} fill="#fff" />
    </svg>
  );
}

export default function Logo({ size = 30 }: { size?: number }) {
  return (
    <span className="logo" aria-label="SuperManagerAI">
      <LogoMark size={size} />
      <span className="logo-word" aria-hidden="true">
        SuperManager<b>AI</b>
      </span>
    </span>
  );
}
