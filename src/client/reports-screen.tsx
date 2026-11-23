import { useCallback, useEffect, useState } from "react";
import { adminRequest, type AdminReport } from "./admin-api";

const PAGE_SIZE = 50;
const dateTime = (seconds: number): string => new Date(seconds * 1000).toLocaleString("ko-KR");

export function ReportsScreen() {
  const [reports, setReports] = useState<AdminReport[]>([]);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const query = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(offset) });
      setReports((await adminRequest<{ items: AdminReport[] }>(`/reports?${query}`)).items);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "신고 목록을 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }, [offset]);

  useEffect(() => { void load(); }, [load]);

  async function resolve(report: AdminReport, resolution: "processed" | "rejected") {
    const action = resolution === "processed" ? "처리 완료" : "기각";
    if (!window.confirm(`${report.id}번 신고를 ${action} 처리하시겠습니까? 처리한 신고는 미처리 목록에서 사라집니다.`)) return;
    setError("");
    try {
      await adminRequest(`/reports/${report.id}/resolve`, { method: "POST", body: JSON.stringify({ resolution }) });
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "신고 처리에 실패했습니다.");
    }
  }

  return (
    <section className="screen">
      <div className="screen-intro"><p className="muted">미처리 신고만 표시합니다. 처리됨 또는 기각으로 닫으면 목록에서 제외됩니다.</p></div>
      {error && <p className="error-banner" role="alert">{error}</p>}
      {loading ? <p className="empty-state">신고를 불러오는 중…</p> : reports.length === 0 ? <p className="empty-state">미처리 신고가 없습니다.</p> : (
        <div className="report-list-cards">{reports.map(report => (
          <article className="report-card" key={report.id}>
            <div className="comment-heading"><div className="comment-meta"><strong>신고 #{report.id}</strong><span>댓글 #{report.comment_id}</span><time>{dateTime(report.created_at)}</time></div><span className="badge report-badge">{report.reason}</span></div>
            <p className="report-comment">{report.body || "(삭제된 댓글)"}</p>
            <div className="report-detail"><span>신고자 #{report.reporter_id}</span><span>댓글 작성자 #{report.comment_author_id}</span>{report.issue_id !== null && <span>이슈 #{report.issue_id}</span>}{report.block_user === 1 && <span className="badge">신고 시 사용자 차단 요청</span>}</div>
            {report.note && <p className="report-note"><strong>신고 메모</strong>{report.note}</p>}
            <div className="comment-actions"><button className="secondary-button" onClick={() => void resolve(report, "rejected")}>기각</button><button className="primary-button compact" onClick={() => void resolve(report, "processed")}>처리됨</button></div>
          </article>
        ))}</div>
      )}
      <div className="pagination"><button className="secondary-button" disabled={offset === 0 || loading} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>이전</button><span className="muted small">{Math.floor(offset / PAGE_SIZE) + 1} 페이지</span><button className="secondary-button" disabled={reports.length < PAGE_SIZE || loading || offset + PAGE_SIZE > 10000} onClick={() => setOffset(offset + PAGE_SIZE)}>다음</button></div>
    </section>
  );
}
