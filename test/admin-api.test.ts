import { describe, expect, it } from "vitest";
import { validateTeamIssue, type TeamIssueInput } from "../src/client/admin-api";

function validIssue(): TeamIssueInput {
  return {
    category: "사회",
    title: "운영 등록 이슈",
    summary: "요약 내용",
    body: "본문 내용",
    image_url: "https://images.example.org/image.jpg",
    image_attribution: "기관 제공",
    thought_chips: { important: ["중요한 점"], opposing_concerns: ["우려 사항"] },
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
});
