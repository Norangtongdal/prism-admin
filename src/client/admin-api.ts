import type { AuthoredBriefing } from "./authored-briefing";
import type { AuthoredThoughtFlow } from "./thought-flow";
export const CATEGORIES = [
  "정치",
  "사회",
  "경제",
  "국제",
  "환경",
  "과학·기술",
  "교육",
  "문화",
] as const;
export type Category = (typeof CATEGORIES)[number];
/** Categories offered for new team issues (DEC-261202-active-categories). */
export const ACTIVE_CATEGORIES = ["사회", "과학·기술", "교육"] as const satisfies readonly Category[];

export interface AdminComment {
  id: number;
  issue_id: number | null;
  article_id: number | null;
  parent_id: number | null;
  author_id: number;
  body: string;
  created_at: number;
  deleted_at: number | null;
  admin_hidden_at: number | null;
  reports: Array<{ reason: string; note: string | null; created_at: number }>;
}

export interface TeamSource {
  article_id?: number;
  provider: string;
  title: string;
  published_at: string;
  url: string;
  attribution: string;
}

export interface TeamIssueInput {
  category: Category;
  title: string;
  summary: string;
  body: string;
  image_url: string | null;
  image_attribution: string | null;
  thought_chips: { important: string[]; opposing_concerns: string[] };
  /** Authored 내 생각 정리 flow; null lets the API generate steps with AI. */
  thought_flow: AuthoredThoughtFlow | null;
  /** Admin-written briefing fields; null (or a null field) lets the API use the AI briefing. */
  authored_briefing: AuthoredBriefing | null;
  /** Null removes the registered video; omitted responses are from older APIs. */
  related_video?: { video_url: string; thumbnail_url: string | null } | null;
  sources: TeamSource[];
}

export interface TeamIssue extends TeamIssueInput {
  id: number;
  created_at: number;
  updated_at: number;
  status: "draft" | "published";
  sources: Array<TeamSource & { article_id: number }>;
  /** Cached AI briefing JSON, used to prefill the briefing editor. */
  briefing_data?: string | null;
  /** Non-null while a summary/body/source edit awaits a new AI briefing. */
  briefing_stale_token?: string | null;
}

export function teamIssueToInput(issue: TeamIssue): TeamIssueInput {
  return {
    category: issue.category, title: issue.title, summary: issue.summary, body: issue.body,
    image_url: issue.image_url, image_attribution: issue.image_attribution,
    thought_chips: issue.thought_chips, thought_flow: issue.thought_flow ?? null,
    authored_briefing: issue.authored_briefing ?? null,
    related_video: issue.related_video ?? null,
    sources: issue.sources.map(({ article_id: _articleId, ...source }) => source),
  };
}

export function saveTeamIssue(id: number | null, input: TeamIssueInput): Promise<{ item: TeamIssue }> {
  return adminRequest(id === null ? "/issues" : `/issues/${id}`, {
    method: id === null ? "POST" : "PUT",
    body: JSON.stringify(id === null ? { ...input, status: "draft" } : input),
  });
}

export interface AdminDashboard {
  day: {
    date: string;
    time_zone: string;
    signups: number;
    comments: number;
    reports: number;
  };
  open_reports: number;
  issues: {
    live: number;
    archived: number;
    team_published: number;
    team_draft: number;
    hidden: number;
  };
  ai_spend: { month: string; spent_micros: number };
  last_scheduled_run: null | {
    started_at: number;
    finished_at: number;
    status: string;
    summary: unknown;
  };
}

export interface AdminReport {
  id: number;
  comment_id: number;
  reporter_id: number;
  reason: string;
  note: string | null;
  block_user: number;
  created_at: number;
  resolution: null;
  resolved_at: null;
  resolved_by: null;
  body: string;
  comment_author_id: number;
  issue_id: number | null;
}

export interface AdminUserSummary {
  id: number;
  nickname: string;
  email: string;
  created_at: number;
  suspended_at: number | null;
  suspension_reason: string | null;
  suspended_until: number | null;
}

export interface AdminUser extends AdminUserSummary {
  comments: Array<{
    id: number;
    issue_id: number | null;
    article_id: number | null;
    parent_id: number | null;
    body: string;
    created_at: number;
    edited_at: number | null;
    deleted_at: number | null;
    admin_hidden_at: number | null;
  }>;
}

export interface CrawledIssue {
  id: number;
  title: string;
  category: Category;
  updated_at: number;
  live: number;
  hidden_at: number | null;
  pinned_position: number | null;
}

export interface AdminNotice {
  id: number;
  title: string;
  body: string;
  published: number;
  pinned: number;
  created_at: number;
  updated_at: number;
}

export interface AdminNoticeInput {
  title: string;
  body: string;
  published: boolean;
  pinned: boolean;
}

export interface AdminAuditEntry {
  id: number;
  actor: "ADMIN";
  action: string;
  target_type: string;
  target_id: string;
  summary: unknown;
  created_at: number;
}

export async function adminRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.method && init.method !== "GET")
    headers.set("Content-Type", "application/json");
  const response = await fetch(`/api/admin${path}`, {
    credentials: "same-origin",
    ...init,
    headers,
  });
  if (!response.ok) {
    let message = `요청에 실패했습니다 (${response.status}).`;
    try {
      const payload: unknown = await response.json();
      if (
        payload &&
        typeof payload === "object" &&
        "error" in payload &&
        typeof payload.error === "string"
      ) {
        const detail = "detail" in payload && typeof payload.detail === "string" ? payload.detail : null;
        message = detail ??
          (payload.error === "invalid_input"
            ? "입력한 내용을 확인해 주세요."
            : payload.error === "pin_limit"
              ? "고정할 수 있는 항목은 최대 3개입니다."
              : payload.error);
      }
    } catch {
      // Keep the status-based message when the API response is not JSON.
    }
    throw new Error(message);
  }
  return response.json() as Promise<T>;
}

const codePointLength = (value: string): number => Array.from(value).length;
const nonEmptyWithin = (value: string, maximum: number): boolean =>
  value.trim().length > 0 && codePointLength(value) <= maximum;
const validHttpUrl = (value: string, maximum = 2048): boolean => {
  if (!value || value.length > maximum) return false;
  try {
    const url = new URL(value);
    return (
      ["http:", "https:"].includes(url.protocol) &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
};

const VIDEO_THUMBNAIL_HOSTS = ["img1.daumcdn.net", "t1.daumcdn.net"];

function canonicalHttpsUrl(value: string): URL | null {
  if (!validHttpUrl(value)) return null;
  const url = new URL(value);
  return url.protocol === "https:" && url.href.length <= 2048 ? url : null;
}

function validVideoUrl(value: string): boolean {
  const url = canonicalHttpsUrl(value);
  // Match safe_source in the app on the canonical href stored by the API.
  return !!url && url.port !== "0" && url.hostname.includes(".")
    && url.hostname.split(".").every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u.test(label))
    && !/[\p{White_Space}\p{Cc}"'<>\\]/u.test(url.href);
}

function validVideoThumbnailUrl(value: string): boolean {
  const url = canonicalHttpsUrl(value);
  return !!url && !url.port && VIDEO_THUMBNAIL_HOSTS.includes(url.hostname);
}

export function validateTeamIssue(input: TeamIssueInput): string[] {
  const errors: string[] = [];
  if (!CATEGORIES.includes(input.category))
    errors.push("카테고리를 선택해 주세요.");
  if (!nonEmptyWithin(input.title, 160))
    errors.push("제목은 1~160자여야 합니다.");
  if (!nonEmptyWithin(input.summary, 1000))
    errors.push("요약은 1~1,000자여야 합니다.");
  if (!nonEmptyWithin(input.body, 32000))
    errors.push("본문은 1~32,000자여야 합니다.");
  if ((input.image_url === null) !== (input.image_attribution === null))
    errors.push("이미지 URL과 출처 표기는 함께 입력하거나 모두 비워 주세요.");
  if (input.image_url !== null && !validHttpUrl(input.image_url))
    errors.push(
      "이미지 URL은 사용자 정보가 없는 HTTP(S) 주소여야 합니다 (최대 2,048자).",
    );
  if (
    input.image_attribution !== null &&
    !nonEmptyWithin(input.image_attribution, 240)
  )
    errors.push("이미지 출처 표기는 1~240자여야 합니다.");
  if (input.related_video) {
    const { video_url, thumbnail_url } = input.related_video;
    if (!validVideoUrl(video_url))
      errors.push("영상 URL은 사용자 정보가 없는 HTTPS 주소여야 합니다 (최대 2,048자).");
    if (thumbnail_url !== null && !validVideoThumbnailUrl(thumbnail_url))
      errors.push(`영상 썸네일에는 ${VIDEO_THUMBNAIL_HOSTS.join(" 또는 ")}의 HTTPS 주소만 쓸 수 있습니다.`);
  }
  for (const [label, chips] of [
    ["중요한 점", input.thought_chips.important],
    ["반대 측 우려", input.thought_chips.opposing_concerns],
  ] as const) {
    if (chips.length > 8 || chips.some((chip) => !nonEmptyWithin(chip, 120)))
      errors.push(`${label}은 각각 최대 8개, 항목당 1~120자여야 합니다.`);
  }
  if (input.sources.length < 1 || input.sources.length > 8)
    errors.push("출처는 1~8개 입력해 주세요.");
  if (
    new Set(input.sources.map((source) => source.url)).size !==
    input.sources.length
  )
    errors.push("중복된 출처 URL이 있습니다.");
  input.sources.forEach((source, index) => {
    const number = index + 1;
    if (!nonEmptyWithin(source.provider, 80))
      errors.push(`${number}번 출처 제공자는 1~80자여야 합니다.`);
    if (!nonEmptyWithin(source.title, 300))
      errors.push(`${number}번 출처 제목은 1~300자여야 합니다.`);
    if (
      source.published_at.length > 64 ||
      !Number.isFinite(Date.parse(source.published_at))
    )
      errors.push(`${number}번 출처 발행 시각을 확인해 주세요.`);
    if (!validHttpUrl(source.url))
      errors.push(
        `${number}번 출처 URL은 사용자 정보가 없는 HTTP(S) 주소여야 합니다 (최대 2,048자).`,
      );
    if (!nonEmptyWithin(source.attribution, 240))
      errors.push(`${number}번 출처 표기는 1~240자여야 합니다.`);
  });
  return errors;
}

export function validateNoticeInput(input: AdminNoticeInput): string[] {
  const errors: string[] = [];
  if (!input.title.trim() || codePointLength(input.title.trim()) > 120)
    errors.push("공지 제목은 1~120자여야 합니다.");
  if (!input.body.trim() || codePointLength(input.body.trim()) > 10000)
    errors.push("공지 내용은 1~10,000자여야 합니다.");
  return errors;
}

export function validateSuspension(
  reason: string,
  until: number | null,
  now = Math.floor(Date.now() / 1000),
): string[] {
  const errors: string[] = [];
  if (codePointLength(reason) > 240)
    errors.push("정지 사유는 최대 240자까지 입력할 수 있습니다.");
  if (until !== null && (!Number.isSafeInteger(until) || until <= now))
    errors.push("정지 종료 시각은 현재보다 뒤여야 합니다.");
  return errors;
}

/** Demo alignment: operator funnel, step-1 distribution, draft sources and the
 *  latest opinion map for every team issue. */
export interface AdminOverviewIssue {
  id: number;
  title: string;
  category: string;
  funnel: { briefing: number; thought: number; comment: number; map: number };
  comments: { total: number; hidden: number; deleted: number; fromDraft: number; draftEdited: number };
  modes: Array<{ mode: string; n: number }>;
  sources: Array<{ source: string; form: number | null; n: number }>;
  s1: Record<string, number>;
  map: null | {
    analyzedAt: number;
    groups: Array<{ id: string; name: string; count: number; claim: string }>;
  };
}

export interface AdminOverview {
  users: number;
  active: number;
  issues: AdminOverviewIssue[];
  now: number;
}

export const getAdminOverview = (): Promise<AdminOverview> => adminRequest<AdminOverview>("/overview");

/** Drops the cached map; the next app read rebuilds it from current comments. */
export const regenerateMap = (issueId: number): Promise<{ status: string; action: string; started: boolean }> =>
  adminRequest(`/issues/${issueId}/regenerate-map`, { method: "POST", body: "{}" });

export type ExportTable = "participants" | "comments" | "thoughts" | "events" | "users";

/** Browser download URL: the session cookie authorises the proxied request. */
export const exportUrl = (table: ExportTable): string =>
  `/api/admin/export?table=${encodeURIComponent(table)}`;
