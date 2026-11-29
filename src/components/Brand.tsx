/** Identité ORVYN : un anneau d'observation ouvert + un point focal, et le logotype italique. */
export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden>
      <defs>
        <linearGradient id="om-g" x1="6" y1="4" x2="34" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#b6a9ff" />
          <stop offset="1" stopColor="#6d56e8" />
        </linearGradient>
      </defs>
      <path d="M33.5 14.5A15 15 0 1 0 35 20" stroke="url(#om-g)" strokeWidth="3.6" strokeLinecap="round" />
      <circle cx="20" cy="20" r="5.2" fill="url(#om-g)" />
      <circle cx="33.6" cy="9.6" r="2.6" fill="#e9e5ff" />
    </svg>
  );
}

export function Logo({ size = 28, text = true }: { size?: number; text?: boolean }) {
  return (
    <span className="logo-lockup" aria-label="ORVYN">
      <LogoMark size={size} />
      {text && <span className="logo-word" style={{ fontSize: size * 0.82 }}>ORVYN</span>}
    </span>
  );
}
