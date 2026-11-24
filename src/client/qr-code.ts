export const ISSUE_ENTRY_BASE_URL = "https://wprism.bdev.io/";

export function parseIssueId(value: string): number | null {
  const trimmed = value.trim();
  if (!/^[1-9]\d*$/.test(trimmed)) return null;
  const issueId = Number(trimmed);
  return Number.isSafeInteger(issueId) ? issueId : null;
}

export function issueEntryUrl(issueId: number): string | null {
  if (!Number.isSafeInteger(issueId) || issueId <= 0) return null;
  const url = new URL(ISSUE_ENTRY_BASE_URL);
  url.searchParams.set("issue", String(issueId));
  return url.toString();
}
