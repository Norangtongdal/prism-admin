import { useEffect, useState } from "react";
import { exportUrl, getAdminOverview, regenerateMap, type AdminOverview, type AdminOverviewIssue, type ExportTable } from "./admin-api";

const EXPORTS: Array<{ table: ExportTable; label: string }> = [
  { table: "participants", label: "참여자 CSV" },
  { table: "comments", label: "댓글 CSV" },
  { table: "thoughts", label: "생각 기록 CSV" },
  { table: "events", label: "행동 이벤트 CSV" },
  { table: "users", label: "계정 CSV" },
];

function percent(part: number, total: number): string {
  return total === 0 ? "0%" : `${Math.round((part / total) * 100)}%`;
}

function Funnel({ issue }: { issue: AdminOverviewIssue }) {
  const total = Math.max(issue.funnel.briefing, 1);
  const steps: Array<[string, number]> = [
    ["브리핑", issue.funnel.briefing],
    ["생각 정리", issue.funnel.thought],
    ["댓글", issue.funnel.comment],
    ["의견 지도", issue.funnel.map],
  ];
  return (
    <div className="overview-funnel">
      {steps.map(([label, value]) => (
        <div key={label} className="overview-funnel-row">
          <span>{label}</span>
          <div className="overview-bar"><i style={{ width: percent(value, total) }} /></div>
          <strong>{value}</strong>
        </div>
      ))}
    </div>
  );
}

function IssuePanel({ issue, onRegenerated }: { issue: AdminOverviewIssue; onRegenerated: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const s1 = Object.entries(issue.s1).sort((a, b) => b[1] - a[1]).slice(0, 6);
  return (
    <article className="overview-card">
      <header className="section-heading">
        <div>
          <h2>{issue.title}</h2>
          <p className="muted small">{issue.category} · 이슈 #{issue.id}</p>
        </div>
        <button
          className="secondary"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            setError("");
            void regenerateMap(issue.id)
              .then(() => onRegenerated())
              .catch(cause => setError(cause instanceof Error ? cause.message : "의견 지도를 다시 만들지 못했습니다."))
              .finally(() => setBusy(false));
          }}
        >
          {busy ? "다시 만드는 중…" : "의견 지도 다시 만들기"}
        </button>
      </header>
      {error && <p className="error" role="alert">{error}</p>}
      <Funnel issue={issue} />
      <div className="overview-grid">
        <section>
          <h3>1단계 선택</h3>
          {s1.length === 0 ? <p className="muted small">아직 기록이 없습니다.</p> : (
            <ul className="overview-list">
              {s1.map(([label, count]) => <li key={label}><span>{label}</span><strong>{count}</strong></li>)}
            </ul>
          )}
        </section>
        <section>
          <h3>초안 출처·양식</h3>
          {issue.sources.length === 0 ? <p className="muted small">아직 초안이 없습니다.</p> : (
            <ul className="overview-list">
              {issue.sources.map(item => (
                <li key={`${item.source}-${item.form}`}>
                  <span>{item.source === "ai" ? "AI" : "문장틀"}{item.form ? ` · 양식 ${item.form}` : ""}</span>
                  <strong>{item.n}</strong>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section>
          <h3>댓글 상태</h3>
          <ul className="overview-list">
            <li><span>전체</span><strong>{issue.comments.total}</strong></li>
            <li><span>숨김</span><strong>{issue.comments.hidden}</strong></li>
            <li><span>삭제</span><strong>{issue.comments.deleted}</strong></li>
            <li><span>초안에서 씀</span><strong>{issue.comments.fromDraft}</strong></li>
            <li><span>초안 고쳐 씀</span><strong>{issue.comments.draftEdited}</strong></li>
          </ul>
        </section>
        <section>
          <h3>의견 지도</h3>
          {!issue.map ? <p className="muted small">아직 만들어진 지도가 없습니다.</p> : (
            <>
              <p className="muted small">{new Date(issue.map.analyzedAt * 1000).toLocaleString("ko-KR")} · {issue.map.groups.length}묶음</p>
              <ul className="overview-list">
                {issue.map.groups.map(group => (
                  <li key={group.id}><span>{group.name}</span><strong>{group.count}</strong></li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>
    </article>
  );
}

export function OverviewScreen() {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    setError("");
    void getAdminOverview()
      .then(setOverview)
      .catch(cause => setError(cause instanceof Error ? cause.message : "운영 지표를 불러오지 못했습니다."));
  }, [reload]);

  if (error) return <p className="error-banner" role="alert">{error}</p>;
  if (!overview) return <p className="empty-state">운영 지표를 불러오는 중…</p>;

  return (
    <section className="screen">
      <div className="screen-intro">
        <p className="muted">시연 운영 지표 · {new Date(overview.now * 1000).toLocaleString("ko-KR")}</p>
        <div className="overview-exports">
          {EXPORTS.map(item => (
            <a key={item.table} className="secondary" href={exportUrl(item.table)} download>{item.label}</a>
          ))}
        </div>
      </div>
      <div className="stats-grid">
        <article className="stat-card"><span>전체 참여자</span><strong>{overview.users}</strong></article>
        <article className="stat-card"><span>최근 10분 활동</span><strong>{overview.active}</strong></article>
      </div>
      {overview.issues.length === 0 ? <p className="empty-state">게시한 팀 이슈가 없습니다.</p> : (
        <div className="overview-issues">
          {overview.issues.map(issue => (
            <IssuePanel key={issue.id} issue={issue} onRegenerated={() => setReload(value => value + 1)} />
          ))}
        </div>
      )}
    </section>
  );
}
