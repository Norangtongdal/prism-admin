import { useCallback, useEffect, useState } from "react";
import { adminRequest, type AdminComment } from "./admin-api";

type Status = "recent" | "reported";
const PAGE_SIZE = 50;

function timestamp(value: number): string {
  return new Date(value * 1000).toLocaleString("ko-KR");
}

export function CommentsScreen() {
  const [status, setStatus] = useState<Status>("recent");
  const [offset, setOffset] = useState(0);
  const [comments, setComments] = useState<AdminComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const query = new URLSearchParams({ status, limit: String(PAGE_SIZE), offset: String(offset) });
      const result = await adminRequest<{ items: AdminComment[] }>(`/comments?${query}`);
      setComments(result.items);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "댓글을 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }, [status, offset]);

  useEffect(() => { void load(); }, [load]);

  async function mutate(comment: AdminComment, action: "hide" | "unhide" | "delete") {
    const actionLabel = action === "hide" ? "숨김" : action === "unhide" ? "숨김 해제" : "삭제";
    if (!window.confirm(`${comment.id}번 댓글을 ${actionLabel}하시겠습니까?`)) return;
    setError("");
    try {
      const method = action === "delete" ? "DELETE" : "POST";
      await adminRequest(`/comments/${comment.id}${action === "delete" ? "" : `/${action}`}`, {
        method,
        body: "{}",
      });
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : `${actionLabel}에 실패했습니다.`);
    }
  }

  return (
    <section className="screen">
      <div className="screen-intro"><div><p className="muted">최근 댓글을 살펴보고 신고된 댓글을 조치합니다.</p></div></div>
      <div className="toolbar">
        <div className="tabs" role="tablist" aria-label="댓글 목록">
          <button role="tab" aria-selected={status === "recent"} className={status === "recent" ? "tab active" : "tab"} onClick={() => { setStatus("recent"); setOffset(0); }}>최근 댓글</button>
          <button role="tab" aria-selected={status === "reported"} className={status === "reported" ? "tab active" : "tab"} onClick={() => { setStatus("reported"); setOffset(0); }}>신고 댓글</button>
        </div>
        <span className="muted small">페이지당 {PAGE_SIZE}개</span>
      </div>
      {error && <p className="error-banner" role="alert">{error}</p>}
      {loading ? <p className="empty-state">댓글을 불러오는 중…</p> : comments.length === 0 ? <p className="empty-state">표시할 댓글이 없습니다.</p> : (
        <div className="comment-list">
          {comments.map(comment => (
            <article className="comment-card" key={comment.id}>
              <div className="comment-heading">
                <div className="comment-meta"><strong>댓글 #{comment.id}</strong><span>작성자 #{comment.author_id}</span><time>{timestamp(comment.created_at)}</time></div>
                {comment.admin_hidden_at !== null && <span className="badge hidden-badge">숨김</span>}
                {comment.deleted_at !== null && <span className="badge">삭제된 댓글</span>}
              </div>
              <p className={comment.deleted_at !== null ? "comment-body deleted-body" : "comment-body"}>{comment.body || "(내용 없음)"}</p>
              {comment.reports.length > 0 && <div className="report-list"><strong>신고 내용</strong>{comment.reports.map((report, index) => <div className="report-item" key={`${report.created_at}-${index}`}><span className="badge report-badge">{report.reason}</span>{report.note && <span>{report.note}</span>}<time>{timestamp(report.created_at)}</time></div>)}</div>}
              <div className="comment-actions">
                {comment.admin_hidden_at === null ? <button className="secondary-button" disabled={comment.deleted_at !== null} onClick={() => void mutate(comment, "hide")}>숨기기</button> : <button className="secondary-button" disabled={comment.deleted_at !== null} onClick={() => void mutate(comment, "unhide")}>숨김 해제</button>}
                <button className="danger-button" disabled={comment.deleted_at !== null} onClick={() => void mutate(comment, "delete")}>삭제</button>
              </div>
            </article>
          ))}
        </div>
      )}
      <div className="pagination">
        <button className="secondary-button" disabled={offset === 0 || loading} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>이전</button>
        <span className="muted small">{Math.floor(offset / PAGE_SIZE) + 1} 페이지</span>
        <button className="secondary-button" disabled={comments.length < PAGE_SIZE || loading || offset + PAGE_SIZE > 10000} onClick={() => setOffset(offset + PAGE_SIZE)}>다음</button>
      </div>
    </section>
  );
}
