/** Plural suffix: `s(2)` → "s", `s(2, "y")` → "ies", `s(1, "y")` → "y". */
export function s(value: number, end: "" | "y" = ""): string {
  if (value === 1) return end;
  return end === "y" ? "ies" : "s";
}

/** Byte size with SI units, as in "1.23 MB". Input is in bytes. */
export function formatBytes(n: number): string {
  if (!Number.isFinite(n)) return "NaN";
  const units = [
    ["E", 1e18],
    ["P", 1e15],
    ["T", 1e12],
    ["G", 1e9],
    ["M", 1e6],
    ["k", 1e3],
  ] as const;
  for (const [unit, value] of units) {
    if (n / value >= 1) return `${trimNumber(n / value)} ${unit}B`;
  }
  return `${n} byte${n > 1 ? "s" : ""}`;
}

/** Keeps at most 4 characters ("1.23", "12.3", "123") and drops trailing zeros. */
function trimNumber(n: number): string {
  return n
    .toFixed(2)
    .slice(0, 4)
    .replace(/[.]0*$/, "");
}

/** Date and time, as in "20 Dec 2026, 16:51:30". */
export function formatDateTime(date: Date, timeZone?: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(date);
}

/** How long ago an account was created, as in "7 years ago". */
export function registration(createdAt: Date, now: Date): { text: string; cakeday: boolean } {
  const diff = new Date(now.getTime() - createdAt.getTime());
  const years = diff.getUTCFullYear() - 1970;
  const months = diff.getUTCMonth();
  const days = diff.getUTCDate() - 1;
  const text = years
    ? `${years} year${s(years)} ago`
    : months
      ? `${months} month${s(months)} ago`
      : `${days} day${s(days)} ago`;
  return { text, cakeday: years >= 1 && months === 0 && days === 0 };
}

/** Whether a time zone name is understood by the runtime. */
export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone });
    return true;
  } catch {
    return false;
  }
}
