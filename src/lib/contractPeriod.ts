/** True when a contract would end before it starts. Dates are YYYY-MM-DD, times HH:mm[:ss]. */
export function endsBeforeStart(
  startDate: string,
  startTime: string | null | undefined,
  endDate: string,
  endTime: string | null | undefined,
): boolean {
  if (endDate !== startDate) return endDate < startDate;
  if (!startTime || !endTime) return false;
  return endTime.slice(0, 5) < startTime.slice(0, 5);
}
