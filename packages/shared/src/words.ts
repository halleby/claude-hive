// Figures in words, for the page and for the messages the backend writes to sessions alike
// (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md): the size's past figures are worded on both sides.

/**
 * "850", "1.2k", "148k", "1.72M", "12.4M". Each step starts where the one below would round up into it, so 9,999 reads
 * "10k", never "10.0k", and 999,999 reads "1.00M", never "1000k". Past a billion it reads "1.23B", from where "M"
 * would round to "1000.0M".
 */
export function tokenCount(n: number): string {
  if (n < 1000) return String(n);
  if (n < 9_950) return `${(n / 1000).toFixed(1)}k`;
  if (n < 999_500) return `${Math.round(n / 1000)}k`;
  if (n < 999_950_000) return `${(n / 1e6).toFixed(n < 9_995_000 ? 2 : 1)}M`;
  return `${(n / 1e9).toFixed(n < 9_995_000_000 ? 2 : 1)}B`;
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
