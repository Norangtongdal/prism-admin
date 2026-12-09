import { afterEach, describe, expect, it, vi } from "vitest";
import { parseThoughtFlowText } from "../src/client/thought-flow";
import { currentAuthoredBriefing, parseAuthoredBriefingText, validateAuthoredBriefing } from "../src/client/authored-briefing";
import flowExample from "../src/client/thought-flow-example.json";
import { adminRequest, saveTeamIssue, teamIssueToInput, validateNoticeInput, validateSuspension, validateTeamIssue, type AdminNoticeInput, type TeamIssue, type TeamIssueInput } from "../src/client/admin-api";

afterEach(() => vi.unstubAllGlobals());

function validIssue(): TeamIssueInput {
  return {
    category: "사회",
    title: "운영 등록 이슈",
    summary: "요약 내용",
    body: "본문 내용",
    image_url: "https://images.example.org/image.jpg",
    image_attribution: "기관 제공",
    thought_chips: { important: ["중요한 점"], opposing_concerns: ["우려 사항"] },
    thought_flow: null,
    authored_briefing: null,
    sources: [{
      provider: "기관 자료",
      title: "자료 제목",
      published_at: "2026-11-23T09:00:00Z",
      url: "https://source.example.org/report",
      attribution: "기관명, 자료 제목",
    }],
  };
}

describe("team issue client validation", () => {
  it("accepts an API-valid issue and handles Unicode code point limits", () => {
    expect(validateTeamIssue(validIssue())).toEqual([]);
    expect(validateTeamIssue({ ...validIssue(), title: "가".repeat(160) })).toEqual([]);
    expect(validateTeamIssue({ ...validIssue(), title: "가".repeat(161) })).toContain("제목은 1~160자여야 합니다.");
  });

  it("rejects mismatched image attribution, repeated source URLs, and unsafe URLs", () => {
    const issue = validIssue();
    expect(validateTeamIssue({ ...issue, image_attribution: null })).toContain("이미지 URL과 출처 표기는 함께 입력하거나 모두 비워 주세요.");
    expect(validateTeamIssue({ ...issue, image_url: "javascript:alert(1)" })).toContain("이미지 URL은 사용자 정보가 없는 HTTP(S) 주소여야 합니다 (최대 2,048자).");
    expect(validateTeamIssue({ ...issue, sources: [...issue.sources, { ...issue.sources[0] }] })).toContain("중복된 출처 URL이 있습니다.");
    expect(validateTeamIssue({ ...issue, sources: [{ ...issue.sources[0], url: "https://user:pass@example.org/" }] })).toContain("1번 출처 URL은 사용자 정보가 없는 HTTP(S) 주소여야 합니다 (최대 2,048자).");
  });

  it("validates video URLs and thumbnails against the app's HTTPS and host restrictions", () => {
    const validate = (video_url: string, thumbnail_url: string | null = null) =>
      validateTeamIssue({ ...validIssue(), related_video: { video_url, thumbnail_url } });
    expect(validate("https://video.example.org/watch", "https://img1.daumcdn.net/thumb.jpg")).toEqual([]);
    expect(validate("HTTPS://VIDEO.EXAMPLE.ORG:443/watch", "https://t1.daumcdn.net:443/thumb.jpg")).toEqual([]);
    expect(validate("https://video.example.org/watch")).toEqual([]);
    expect(validate("http://video.example.org/watch")).toHaveLength(1);
    expect(validate("")).toHaveLength(1);
    expect(validate("javascript:alert(1)")).toHaveLength(1);
    expect(validate("https://localhost/watch")).toHaveLength(1);
    expect(validate("https://bad_label.example.org/watch")).toHaveLength(1);
    expect(validate("https://video.example.org:0/watch")).toHaveLength(1);
    expect(validate("https://video.example.org/isn't")).toHaveLength(1);
    for (const thumbnail of ["http://img1.daumcdn.net/thumb.jpg", "https://img1.daumcdn.net.example.org/thumb.jpg",
      "https://img1.daumcdn.net:8443/thumb.jpg", "https://name:pass@img1.daumcdn.net/thumb.jpg",
      `https://img1.daumcdn.net/${"a".repeat(2048)}`]) {
      expect(validate("https://video.example.org/watch", thumbnail)).toHaveLength(1);
    }
    expect(validate(`https://video.example.org/${"가".repeat(230)}`)).toHaveLength(1);
  });

  it("sends registered media on create and reopen, and serializes an explicit removal", async () => {
    const input = { ...validIssue(), related_video: { video_url: "https://video.example.org/watch", thumbnail_url: "https://img1.daumcdn.net/thumb.jpg" } };
    const item: TeamIssue = { ...input, id: 42, created_at: 1, updated_at: 1, status: "draft",
      sources: input.sources.map(source => ({ ...source, article_id: 72 })) };
    const request = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ item }));
    vi.stubGlobal("fetch", request);
    const saved = await saveTeamIssue(null, input);
    const reopened = teamIssueToInput(saved.item);
    expect(reopened).toEqual(input);
    await saveTeamIssue(42, { ...reopened, title: "수정" });
    await saveTeamIssue(42, { ...reopened, related_video: { ...input.related_video, thumbnail_url: null } });
    await saveTeamIssue(42, { ...reopened, related_video: null });
    expect(request.mock.calls.map(([url, init]) => [url, init.method, JSON.parse(String(init.body))]))
      .toEqual([
        ["/api/admin/issues", "POST", { ...input, status: "draft" }],
        ["/api/admin/issues/42", "PUT", { ...input, title: "수정" }],
        ["/api/admin/issues/42", "PUT", { ...input, related_video: { ...input.related_video, thumbnail_url: null } }],
        ["/api/admin/issues/42", "PUT", { ...input, related_video: null }],
      ]);
    expect(teamIssueToInput({ ...item, related_video: undefined }).related_video).toBeNull();
  });
});

describe("extended admin form validation", () => {
  it("matches notice title/body requirements", () => {
    const valid: AdminNoticeInput = { title: "점검 안내", body: "서비스 점검을 안내합니다.", published: false, pinned: false };
    expect(validateNoticeInput(valid)).toEqual([]);
    expect(validateNoticeInput({ ...valid, title: "가".repeat(121) })).toContain("공지 제목은 1~120자여야 합니다.");
    expect(validateNoticeInput({ ...valid, body: " " })).toContain("공지 내용은 1~10,000자여야 합니다.");
    expect(validateNoticeInput({ ...valid, body: "가".repeat(10001) })).toContain("공지 내용은 1~10,000자여야 합니다.");
  });

  it("accepts optional suspension fields and rejects invalid reason length or past expiry", () => {
    const now = 1_800_000_000;
    expect(validateSuspension("", null, now)).toEqual([]);
    expect(validateSuspension("운영 정책 위반", now + 3600, now)).toEqual([]);
    expect(validateSuspension("가".repeat(241), null, now)).toContain("정지 사유는 최대 240자까지 입력할 수 있습니다.");
    expect(validateSuspension("사유", now, now)).toContain("정지 종료 시각은 현재보다 뒤여야 합니다.");
  });

  it("turns a pin-limit conflict into an actionable Korean message", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "pin_limit" }), { status: 409 })));
    await expect(adminRequest("/notices", { method: "POST", body: "{}" })).rejects.toThrow("고정할 수 있는 항목은 최대 3개입니다.");
  });
});

describe("authored thought flow editor", () => {
  it("accepts the example, treats empty text as no flow, and names missing branches", () => {
    expect(parseThoughtFlowText(JSON.stringify(flowExample))).toMatchObject({ errors: [] });
    expect(parseThoughtFlowText("  ")).toEqual({ flow: null, errors: [] });
    expect(parseThoughtFlowText("{").errors).toEqual(["질문 흐름 JSON 형식이 올바르지 않습니다."]);
    const broken = structuredClone(flowExample) as Record<string, any>;
    delete broken.step2["아직 잘 모르겠어요"];
    expect(parseThoughtFlowText(JSON.stringify(broken)).errors).toContain("2단계 「아직 잘 모르겠어요」: 흐름이 없습니다.");
  });

  it("rejects the extra keys the API rejects", () => {
    const branch = (flowExample as { issues: string[] }).issues[0];
    const extraStep2 = structuredClone(flowExample) as Record<string, any>;
    extraStep2.step2[branch].memo = "메모";
    expect(parseThoughtFlowText(JSON.stringify(extraStep2)).errors).toContain(`2단계 「${branch}」: 항목은 question, keywords, clues, next 네 가지만 쓸 수 있습니다.`);
    const extraStep3 = structuredClone(flowExample) as Record<string, any>;
    const firstKeyword = extraStep3.step2[branch].keywords[0];
    extraStep3.step2[branch].next[firstKeyword].memo = "메모";
    expect(parseThoughtFlowText(JSON.stringify(extraStep3)).errors).toContain(`3단계 「${branch} → ${firstKeyword}」: 항목은 question, keywords 두 가지만 쓸 수 있습니다.`);
    const strayNext = structuredClone(flowExample) as Record<string, any>;
    strayNext.step2[branch].next["지운 단서"] = { question: "남은 질문인가요?", keywords: ["가", "나", "다"] };
    expect(parseThoughtFlowText(JSON.stringify(strayNext)).errors).toContain(`2단계 「${branch}」: next에 키워드·단서가 아닌 항목이 있습니다: 지운 단서`);
  });
});

describe("demo alignment client helpers", () => {
  it("builds the proxied CSV URL and posts the force-regenerate action", async () => {
    const { exportUrl, regenerateMap } = await import("../src/client/admin-api");
    expect(exportUrl("participants")).toBe("/api/admin/export?table=participants");
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => Response.json({ status: "ok", action: "regenerate-map", started: true }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await regenerateMap(42)).toMatchObject({ action: "regenerate-map" });
    const [, init] = fetchMock.mock.calls[0];
    expect(fetchMock.mock.calls[0][0]).toBe("/api/admin/issues/42/regenerate-map");
    expect(init?.method).toBe("POST");
    expect(new Headers(init?.headers).get("Content-Type")).toBe("application/json");
  });
});

describe("authored briefing editor", () => {
  const empty = { question: null, impacts: null, facts: null, fact_titles: null, related: null };
  const impacts = [
    { situation: "학생", change: "부담이 줄 수 있어요.", worry: "기준이 바뀔까 걱정돼요.", unknown: "시행 시점은 아직 몰라요." },
    { situation: "학부모", change: "계획을 다시 세워야 해요.", worry: "비용이 늘까 걱정돼요.", unknown: "지원 범위는 아직 몰라요." },
    { situation: "교직원", change: "안내할 일이 늘어요.", worry: "문의가 몰릴까 걱정돼요.", unknown: "세부 지침은 아직 몰라요." },
  ];
  const full = {
    question: "어떤 기준이 공정할까요?", impacts,
    facts: ["첫 사실이에요.", "둘째 사실이에요.", "셋째 사실이에요."], fact_titles: ["무슨 일", "어디까지", "대응"],
    related: [{ url: "https://source.example.org/report", image_url: "https://images.example.org/t.jpg", video_url: null }],
  };

  it("accepts the API shape and treats empty text as AI-generated", () => {
    expect(validateAuthoredBriefing(full)).toEqual([]);
    expect(validateAuthoredBriefing(empty)).toEqual([]);
    expect(parseAuthoredBriefingText("")).toEqual({ briefing: null, errors: [] });
    expect(parseAuthoredBriefingText(JSON.stringify(full)).briefing).toEqual(full);
  });

  it("mirrors the API rules for each field", () => {
    expect(validateAuthoredBriefing({ ...empty, question: "물음표가 없어요." })[0]).toContain("오늘의 질문");
    expect(validateAuthoredBriefing({ ...empty, question: "두 개인가요? 정말일까요?" })[0]).toContain("오늘의 질문");
    expect(validateAuthoredBriefing({ ...empty, impacts: impacts.slice(0, 2) })).toContain("영향(impacts)은 3~4개여야 합니다.");
    expect(validateAuthoredBriefing({ ...empty, impacts: [impacts[0], impacts[0], impacts[1]] })[0]).toContain("겹칩니다");
    expect(validateAuthoredBriefing({ ...empty, impacts: [impacts[0], impacts[1], { ...impacts[2], worry: "걱정된다." }] })[0]).toContain("영향 3번");
    expect(validateAuthoredBriefing({ ...empty, facts: ["다 체 문장이다."] })[0]).toContain("30초 상황 정리 1번");
    expect(validateAuthoredBriefing({ ...empty, fact_titles: ["제목"] })[0]).toContain("소제목");
    expect(validateAuthoredBriefing({ ...full, fact_titles: ["하나"] })[0]).toContain("소제목");
    expect(validateAuthoredBriefing({ ...empty, related: [{ url: "javascript:alert(1)", image_url: null, video_url: null }] })[0]).toContain("관련 기사·영상 1번");
    expect(validateAuthoredBriefing({ ...empty, related: [{ url: "https://a.example.org", image_url: "", video_url: null }] })[0]).toContain("image_url");
    expect(validateAuthoredBriefing({ ...empty, extra: 1 })[0]).toContain("다섯 가지");
  });

  it("prefills from stored overrides and the cached AI briefing", () => {
    const cached = JSON.stringify({ question: "AI 질문은 무엇일까요?", impacts, facts: full.facts, fact_titles: full.fact_titles,
      related: [{ id: 1, url: "https://source.example.org/report", title: "t", provider: "p", category: "사회", published_at: "2026-11-23", summary: null, ai_generated: false, summary_model: null, image_url: "https://images.example.org/t.jpg" }],
      body: ["본문이에요."] });
    expect(currentAuthoredBriefing(null, cached)).toEqual({ ...full, question: "AI 질문은 무엇일까요?" });
    expect(currentAuthoredBriefing({ ...empty, question: "직접 쓴 질문일까요?" }, cached).question).toBe("직접 쓴 질문일까요?");
    expect(currentAuthoredBriefing(null, JSON.stringify({ question: "잘못된 질문", impacts: [] }))).toEqual(empty);
    expect(currentAuthoredBriefing(null, null)).toEqual(empty);
  });

  it("shows the API briefing error detail", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "invalid_briefing", detail: "관련 기사·영상 1번: 이 이슈의 출처이거나 같은 분야의 공개 기사여야 합니다." }, { status: 400 })));
    await expect(adminRequest("/issues/1", { method: "PUT", body: "{}" })).rejects.toThrow("관련 기사·영상 1번");
  });
});
