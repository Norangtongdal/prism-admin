import { useCallback, useEffect, useState } from "react";
import { adminRequest, type CrawledIssue } from "./admin-api";

const PAGE_SIZE = 50;
const dateTime = (seconds: number): string => new Date(seconds * 1000).toLocaleString("ko-KR");

interface CrawledIssuesScreenProps {
  onGenerateQr: (issueId: number) => void;
}

export function CrawledIssuesScreen({ onGenerateQr }: CrawledIssuesScreenProps) {
  const [query, setQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [issues, setIssues] = useState<CrawledIssue[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ q: appliedQuery, limit: String(PAGE_SIZE), offset: String(offset) });
      setIssues((await adminRequest<{ items: CrawledIssue[] }>(`/crawled-issues?${params}`)).items);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "수집 이슈를 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }, [appliedQuery, offset]);

  useEffect(() => { void load(); }, [load]);

  function search(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = query.trim();
    if (trimmed.length > 120) {
      setError("검색어는 최대 120자까지 입력할 수 있습니다.");
      return;
    }
    setOffset(0);
    setAppliedQuery(trimmed);
  }

  async function mutate(issue: CrawledIssue, action: "hide" | "unhide" | "pin" | "unpin" | "regenerate-briefing") {
    const labels = { hide: "숨김", unhide: "숨김 해제", pin: "홈 상단 고정", unpin: "고정 해제", "regenerate-briefing": "브리핑 재생성 예약" } as const;
    const label = labels[action];
    if (action === "regenerate-briefing" && !window.confirm(`“${issue.title}”의 브리핑 재생성을 예약하시겠습니까? 다음 정기 요약 실행에서 다시 생성됩니다.`)) return;
    setError("");
    try {
      await adminRequest(`/crawled-issues/${issue.id}/${action}`, { method: "POST", body: "{}" });
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : `${label} 요청에 실패했습니다.`);
    }
  }

  return (
    <section className="screen">
      <div className="screen-intro"><p className="muted">자동 수집된 실시간·보관 이슈를 검색하고 노출과 홈 고정을 관리합니다.</p></div>
      <form className="search-toolbar" onSubmit={search}><input aria-label="수집 이슈 검색" placeholder="이슈 제목 검색" maxLength={120} value={query} onChange={event => setQuery(event.target.value)} /><button className="primary-button compact">검색</button></form>
      {error && <p className="error-banner" role="alert">{error}</p>}
      {loading ? <p className="empty-state">이슈를 불러오는 중…</p> : issues.length === 0 ? <p className="empty-state">검색 결과가 없습니다.</p> : <div className="crawled-issue-list">{issues.map(issue => <article className="crawled-issue-card" key={issue.id}>
        <div className="section-heading"><div className="issue-heading"><div className="issue-badges"><span className="category-pill">{issue.category}</span><span className="badge">{issue.live ? "실시간" : "보관"}</span>{issue.hidden_at !== null && <span className="badge hidden-badge">숨김</span>}{issue.pinned_position !== null && <span className="badge pin-badge">홈 고정 #{issue.pinned_position}</span>}</div><h2>{issue.title}</h2><p className="muted small">#{issue.id} · 업데이트 {dateTime(issue.updated_at)}</p></div></div>
        <div className="issue-actions">
          <button className="secondary-button qr-issue-action" onClick={() => onGenerateQr(issue.id)}>QR 코드</button>
          {issue.hidden_at === null ? <button className="secondary-button" onClick={() => void mutate(issue, "hide")}>숨기기</button> : <button className="secondary-button" onClick={() => void mutate(issue, "unhide")}>숨김 해제</button>}
          {issue.pinned_position === null ? <button className="secondary-button" onClick={() => void mutate(issue, "pin")}>홈 상단 고정</button> : <button className="secondary-button" onClick={() => void mutate(issue, "unpin")}>고정 해제</button>}
          <button className="secondary-button" onClick={() => void mutate(issue, "regenerate-briefing")}>브리핑 재생성 예약</button>
        </div>
      </article>)}</div>}
      <div className="pagination"><button className="secondary-button" disabled={offset === 0 || loading} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>이전</button><span className="muted small">{Math.floor(offset / PAGE_SIZE) + 1} 페이지</span><button className="secondary-button" disabled={issues.length < PAGE_SIZE || loading || offset + PAGE_SIZE > 10000} onClick={() => setOffset(offset + PAGE_SIZE)}>다음</button></div>
    </section>
  );
}
