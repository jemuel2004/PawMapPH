/** Reporting periods and labels shared by the analytics API and screens. */
export const PERIODS = {
  "30d": "Last 30 days",
  "90d": "Last 90 days",
  "12m": "Last 12 months",
  ytd: "This year",
  all: "All time",
} as const;
export type Period = keyof typeof PERIODS;

export function readPeriod(v: string | null | undefined): Period {
  return v && v in PERIODS ? (v as Period) : "12m";
}

export type Bucket = "day" | "week" | "month" | "year";

/** Start of the period (null for all time) and the trend bucket size. */
export function periodRange(p: Period) {
  const now = new Date();
  const days = (n: number) => new Date(now.getTime() - n * 86_400_000);
  switch (p) {
    case "30d":
      return { from: days(30), bucket: "day" as Bucket };
    case "90d":
      return { from: days(90), bucket: "week" as Bucket };
    case "12m":
      return { from: new Date(now.getFullYear() - 1, now.getMonth() + 1, 1), bucket: "month" as Bucket };
    case "ytd":
      return { from: new Date(now.getFullYear(), 0, 1), bucket: "month" as Bucket };
    default:
      return { from: null, bucket: "month" as Bucket };
  }
}

export function minutesLabel(m: number | null) {
  if (m == null) return "—";
  if (m < 60) return `${Math.round(m)} min`;
  const h = m / 60;
  return h < 48 ? `${h.toFixed(1)} h` : `${(h / 24).toFixed(1)} days`;
}
