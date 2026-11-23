import { useEffect, useState } from "react";
import { adminRequest, type AdminDashboard } from "./admin-api";

function dateTime(seconds: number): string {
  return new Date(seconds * 1000).toLocaleString("ko-KR");
}

function StatCard({ label, value, detail }: { label: string; value: string | number; detail?: string }) {
  return <article className="stat-card"><span>{label}</span><strong>{value}</strong>{detail && <small>{detail}</small>}</article>;
}

export function DashboardScreen() {
  const [dashboard, setDashboard] = useState<AdminDashboard | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    void adminRequest<AdminDashboard>("/dashboard")
      .then(setDashboard)
      .catch(cause => setError(cause instanceof Error ? cause.message : "대시보드를 불러오지 못했습니다."));
  }, []);

  if (error) return <p className="error-banner" role="alert">{error}</p>;
  if (!dashboard) return <p className="empty-state">대시보드를 불러오는 중…</p>;

  const run = dashboard.last_scheduled_run;
  return (
    <section className="screen">
      <div className="screen-intro"><p className="muted">{dashboard.day.date} · {dashboard.day.time_zone} 기준</p></div>
      <h2 className="dashboard-group-title">오늘</h2>
      <div className="stats-grid">
        <StatCard label="가입자" value={dashboard.day.signups} />
        <StatCard label="댓글" value={dashboard.day.comments} />
        <StatCard label="신고" value={dashboard.day.reports} detail={`미처리 ${dashboard.open_reports}건`} />
      </div>
      <h2 className="dashboard-group-title">콘텐츠와 비용</h2>
      <div className="stats-grid">
        <StatCard label="수집 이슈" value={dashboard.issues.live} detail={`보관 ${dashboard.issues.archived} · 숨김 ${dashboard.issues.hidden}`} />
        <StatCard label="팀 이슈" value={dashboard.issues.team_published} detail={`게시됨 · 초안 ${dashboard.issues.team_draft}`} />
        <StatCard label="이번 달 AI 비용" value={`$${(dashboard.ai_spend.spent_micros / 1_000_000).toFixed(2)}`} detail={`${dashboard.ai_spend.month} UTC`} />
      </div>
      <section className="dashboard-run">
        <div className="section-heading"><div><h2>마지막 크롤링·요약 실행</h2><p className="muted small">{run ? `${dateTime(run.started_at)} 시작 · ${dateTime(run.finished_at)} 종료` : "기록된 실행이 없습니다."}</p></div>{run && <span className={`badge ${run.status === "ok" ? "success-badge" : "warning-badge"}`}>{run.status}</span>}</div>
        {run && run.summary !== null && <pre className="run-summary">{JSON.stringify(run.summary, null, 2)}</pre>}
      </section>
    </section>
  );
}
