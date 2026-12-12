const TZ = "Asia/Manila";
const LOCALE = "en-PH";

type DateInput = Date | string | number | null | undefined;

function toDate(value: DateInput) {
  if (value === null || value === undefined || value === "") return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

const dateFmt = new Intl.DateTimeFormat(LOCALE, { timeZone: TZ, year: "numeric", month: "short", day: "numeric" });
const dateTimeFmt = new Intl.DateTimeFormat(LOCALE, {
  timeZone: TZ, year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
});
const timeFmt = new Intl.DateTimeFormat(LOCALE, { timeZone: TZ, hour: "numeric", minute: "2-digit" });
const monthFmt = new Intl.DateTimeFormat(LOCALE, { timeZone: TZ, year: "numeric", month: "short" });

/** Dates stored as plain `date` columns have no time zone; format them as-is. */
export function formatDate(value: DateInput) {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split("-").map(Number);
    return new Intl.DateTimeFormat(LOCALE, { timeZone: "UTC", year: "numeric", month: "short", day: "numeric" })
      .format(new Date(Date.UTC(y, m - 1, d)));
  }
  const d = toDate(value);
  return d ? dateFmt.format(d) : "—";
}

export function formatDateTime(value: DateInput) {
  const d = toDate(value);
  return d ? dateTimeFmt.format(d) : "—";
}

export function formatTime(value: DateInput) {
  const d = toDate(value);
  return d ? timeFmt.format(d) : "—";
}

export function formatMonth(value: DateInput) {
  const d = toDate(value);
  return d ? monthFmt.format(d) : "—";
}

const rtf = new Intl.RelativeTimeFormat(LOCALE, { numeric: "auto" });

export function formatRelative(value: DateInput, now = Date.now()) {
  const d = toDate(value);
  if (!d) return "—";
  const diff = (d.getTime() - now) / 1000;
  const abs = Math.abs(diff);
  if (abs < 45) return "just now";
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
  if (abs < 86400 * 7) return rtf.format(Math.round(diff / 86400), "day");
  return formatDate(d);
}

export function formatNumber(value: number | string | null | undefined, digits = 0) {
  if (value === null || value === undefined || value === "") return "—";
  const n = Number(value);
  return Number.isFinite(n)
    ? n.toLocaleString(LOCALE, { maximumFractionDigits: digits, minimumFractionDigits: 0 })
    : "—";
}

const compactFmt = new Intl.NumberFormat(LOCALE, { notation: "compact", maximumFractionDigits: 1 });
export function formatCompact(value: number | null | undefined) {
  if (value === null || value === undefined) return "—";
  return value < 10_000 ? value.toLocaleString(LOCALE) : compactFmt.format(value);
}

export function formatPeso(value: number | string | null | undefined) {
  if (value === null || value === undefined || value === "") return "—";
  const n = Number(value);
  if (n === 0) return "Free";
  return n.toLocaleString(LOCALE, { style: "currency", currency: "PHP", maximumFractionDigits: 0 });
}

export function formatBytes(bytes: number | null | undefined) {
  if (!bytes && bytes !== 0) return "—";
  const units = ["B", "KB", "MB", "GB"];
  let n = bytes;
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toFixed(n < 10 && i > 0 ? 1 : 0)} ${units[i]}`;
}

export function formatDistance(meters: number | null | undefined) {
  if (meters === null || meters === undefined) return "";
  return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(meters < 10_000 ? 1 : 0)} km`;
}

export function formatDuration(hours: number | null | undefined) {
  if (hours === null || hours === undefined) return "—";
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} min`;
  if (hours < 48) return `${hours.toFixed(hours < 10 ? 1 : 0)} h`;
  const days = hours / 24;
  return `${days.toFixed(days < 10 ? 1 : 0)} days`;
}

export function formatCoordinate(lat: number, lng: number, digits = 5) {
  return `${lat.toFixed(digits)}, ${lng.toFixed(digits)}`;
}

/** Today's date in Manila as YYYY-MM-DD (for date inputs). */
export function todayInManila() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
}
