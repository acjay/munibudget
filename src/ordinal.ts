/** An ordinal for a rank, e.g. "1st", "2nd", "3rd", "4th". */
export function ordinal(rank: number): string {
  const lastTwo = rank % 100;
  if (lastTwo >= 11 && lastTwo <= 13) {
    return `${rank}th`;
  }

  const suffixes: Record<number, string> = { 1: 'st', 2: 'nd', 3: 'rd' };

  return `${rank}${suffixes[rank % 10] ?? 'th'}`;
}
