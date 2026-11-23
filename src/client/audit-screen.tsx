import { useCallback, useEffect, useState } from "react";
import { adminRequest, type AdminAuditEntry } from "./admin-api";

const PAGE_SIZE = 50;
const dateTime = (seconds: number): string => new Date(seconds * 1000).toLocaleString("ko-KR");

export function AuditScreen() {
  const [targetType, setTargetType] = useState("");
  const [action, setAction] = useState("");
  const [applied, setApplied] = useState({ targetType: "", action: "" });
  const [offset, setOffset] = useState(0);
  const [entries, setEntries] = useState<AdminAuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ target_type: applied.targetType, action: applied.action, limit: String(PAGE_SIZE), offset: String(offset) });
      setEntries((await adminRequest<{ items: AdminAuditEntry[] }>(`/audit-log?${params}`)).items);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "관리 기록을 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }, [applied, offset]);

  useEffect(() => { void load(); }, [load]);

  function filter(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (targetType.length > 40 || action.length > 80) {
      setError("대상 종류는 최대 40자, 작업은 최대 80자까지 입력할 수 있습니다.");
      return;
    }
    setApplied({ targetType: targetType.trim(), action: action.trim() });
    setOffset(0);
  }

  return (
    <section className="screen">
      <div className="screen-intro"><p className="muted">관리 작업은 작업자 “ADMIN”으로 기록되며, 이 목록은 추가·수정·삭제할 수 없습니다.</p></div>
      <form className="audit-filters" onSubmit={filter}><label>대상 종류<input value={targetType} maxLength={40} placeholder="comment, issue, user…" onChange={event => setTargetType(event.target.value)} /></label><label>작업<input value={action} maxLength={80} placeholder="comment.hide, user.suspend…" onChange={event => setAction(event.target.value)} /></label><button className="primary-button compact">필터 적용</button></form>
      {error && <p className="error-banner" role="alert">{error}</p>}
      {loading ? <p className="empty-state">기록을 불러오는 중…</p> : entries.length === 0 ? <p className="empty-state">표시할 관리 기록이 없습니다.</p> : <div className="audit-list">{entries.map(entry => <article className="audit-card" key={entry.id}>
        <div className="audit-heading"><div><strong>{entry.action}</strong><span className="muted small"> · {entry.target_type} #{entry.target_id}</span></div><div className="audit-meta"><span className="badge">작업자 {entry.actor}</span><time>{dateTime(entry.created_at)}</time></div></div>
        <details><summary>작업 세부 정보</summary><pre className="run-summary">{JSON.stringify(entry.summary, null, 2)}</pre></details>
      </article>)}</div>}
      <div className="pagination"><button className="secondary-button" disabled={offset === 0 || loading} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>이전</button><span className="muted small">{Math.floor(offset / PAGE_SIZE) + 1} 페이지</span><button className="secondary-button" disabled={entries.length < PAGE_SIZE || loading || offset + PAGE_SIZE > 10000} onClick={() => setOffset(offset + PAGE_SIZE)}>다음</button></div>
    </section>
  );
}
