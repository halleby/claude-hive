// Figures in words, for the page and for the messages the backend writes to sessions alike
// (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md): the size's past figures are worded on both sides.

/** "850", "1.2k", "148k", "1.72M", "12.4M". */
export function tokenCount(n: number): string {
  if (n < 1000) return String(n);
  if (n < 1e6) return `${n < 1e4 ? (n / 1000).toFixed(1) : Math.round(n / 1000)}k`;
  return `${(n / 1e6).toFixed(n < 1e7 ? 2 : 1)}M`;
}

/** "< 1 min", "2 min", "48 min", "1 h 31 min", "2 h", and past 24 h "1 d 2 h", "1 d". */
export function minutesText(ms: number): string {
  const minutes = Math.floor(Math.max(0, ms) / 60000);
  if (minutes < 1) return "< 1 min";
  if (minutes < 60) return `${minutes} min`;
  if (minutes >= 24 * 60) {
    const days = Math.floor(minutes / (24 * 60));
    const hours = Math.floor((minutes % (24 * 60)) / 60);
    return hours ? `${days} d ${hours} h` : `${days} d`;
  }
  const rest = minutes % 60;
  return rest ? `${Math.floor(minutes / 60)} h ${rest} min` : `${Math.floor(minutes / 60)} h`;
}
