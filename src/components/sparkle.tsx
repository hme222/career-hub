import type { CSSProperties } from "react";

type SparkleProps = {
  /** Diameter in px. */
  size?: number;
  /** CSS color or var(), e.g. "var(--pink)". */
  color?: string;
  twinkle?: boolean;
  /** Seconds. Staggers the twinkle so a field of stars doesn't pulse in sync. */
  delay?: number;
  duration?: number;
  className?: string;
  style?: CSSProperties;
};

/** A single four-point star. Purely decorative, so it is hidden from assistive tech. */
export function Sparkle({
  size = 14,
  color = "var(--lilac)",
  twinkle = true,
  delay = 0,
  duration,
  className = "",
  style,
}: SparkleProps) {
  return (
    <span
      aria-hidden="true"
      className={`star ${twinkle ? "twinkle" : ""} ${className}`}
      style={
        {
          "--size": `${size}px`,
          "--star": color,
          "--delay": `${delay}s`,
          ...(duration ? { "--dur": `${duration}s` } : {}),
          ...style,
        } as CSSProperties
      }
    />
  );
}

type FieldStar = {
  top: string;
  left: string;
  size: number;
  color: string;
  delay: number;
};

const DEFAULT_STARS: FieldStar[] = [
  { top: "6%", left: "8%", size: 18, color: "var(--pink)", delay: 0 },
  { top: "14%", left: "88%", size: 12, color: "var(--sky)", delay: 0.8 },
  { top: "38%", left: "3%", size: 10, color: "var(--mint)", delay: 1.6 },
  { top: "62%", left: "92%", size: 20, color: "var(--lilac)", delay: 0.4 },
  { top: "84%", left: "14%", size: 12, color: "var(--butter)", delay: 2.1 },
  { top: "90%", left: "70%", size: 10, color: "var(--pink)", delay: 1.2 },
];

/** Scatter of stars positioned inside the nearest `relative` parent. */
export function SparkleField({ stars = DEFAULT_STARS }: { stars?: FieldStar[] }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {stars.map((s, i) => (
        <Sparkle
          key={i}
          size={s.size}
          color={s.color}
          delay={s.delay}
          className="absolute"
          style={{ top: s.top, left: s.left }}
        />
      ))}
    </div>
  );
}
