import { useCallback, useEffect, useState } from "react";
import { adminRequest, validateSuspension, type AdminUser, type AdminUserSummary } from "./admin-api";

const PAGE_SIZE = 50;
const dateTime = (seconds: number): string => new Date(seconds * 1000).toLocaleString("ko-KR");
const isSuspended = (user: AdminUserSummary): boolean => user.suspended_at !== null
  && (user.suspended_until === null || user.suspended_until > Math.floor(Date.now() / 1000));

function localDateTimeValue(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export function UsersScreen() {
  const [query, setQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [selected, setSelected] = useState<AdminUser | null>(null);
  const [reason, setReason] = useState("");
  const [until, setUntil] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [validationErrors, setValidationErrors] = useState<string[]>([]);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ q: appliedQuery, limit: String(PAGE_SIZE), offset: String(offset) });
      setUsers((await adminRequest<{ items: AdminUserSummary[] }>(`/users?${params}`)).items);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "사용자 목록을 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }, [appliedQuery, offset]);

  useEffect(() => { void loadUsers(); }, [loadUsers]);

  async function selectUser(id: number) {
    setError("");
    setValidationErrors([]);
    try {
      const result = await adminRequest<{ item: AdminUser }>(`/users/${id}`);
      setSelected(result.item);
      const activeSuspension = isSuspended(result.item);
      setReason(activeSuspension ? result.item.suspension_reason ?? "" : "");
      setUntil(activeSuspension && result.item.suspended_until ? localDateTimeValue(new Date(result.item.suspended_until * 1000)) : "");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "사용자 정보를 불러오지 못했습니다.");
    }
  }

  function search(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = query.trim();
    if (trimmed.length > 100) {
      setError("검색어는 최대 100자까지 입력할 수 있습니다.");
      return;
    }
    setSelected(null);
    setOffset(0);
    setAppliedQuery(trimmed);
  }

  async function suspend() {
    if (!selected) return;
    const untilSeconds = until ? Math.floor(new Date(until).getTime() / 1000) : null;
    const errors = validateSuspension(reason, untilSeconds);
    setValidationErrors(errors);
    if (errors.length) return;
    if (!window.confirm(`사용자 #${selected.id}의 계정을 정지하시겠습니까?`)) return;
    setError("");
    try {
      await adminRequest(`/users/${selected.id}/suspend`, {
        method: "POST",
        body: JSON.stringify({ reason: reason.trim() || null, until: untilSeconds }),
      });
      await selectUser(selected.id);
      await loadUsers();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "사용자 정지에 실패했습니다.");
    }
  }

  async function unsuspend() {
    if (!selected || !window.confirm(`사용자 #${selected.id}의 정지를 해제하시겠습니까?`)) return;
    setError("");
    try {
      await adminRequest(`/users/${selected.id}/unsuspend`, { method: "POST", body: "{}" });
      await selectUser(selected.id);
      await loadUsers();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "정지 해제에 실패했습니다.");
    }
  }

  return (
    <section className="screen">
      <div className="screen-intro"><p className="muted">ID, 닉네임 또는 이메일로 검색할 수 있습니다. 비밀번호 해시와 세션 정보는 표시하지 않습니다.</p></div>
      <form className="search-toolbar" onSubmit={search}><input aria-label="사용자 검색" placeholder="ID, 닉네임, 이메일 검색" value={query} maxLength={100} onChange={event => setQuery(event.target.value)} /><button className="primary-button compact">검색</button></form>
      {error && <p className="error-banner" role="alert">{error}</p>}
      <div className="user-columns">
        <section className="user-list-panel">
          <h2>사용자 목록</h2>
          {loading ? <p className="empty-state">사용자를 불러오는 중…</p> : users.length === 0 ? <p className="empty-state">검색 결과가 없습니다.</p> : <div className="user-list">{users.map(user => <button className={`user-list-item ${selected?.id === user.id ? "selected" : ""}`} key={user.id} onClick={() => void selectUser(user.id)}><strong>#{user.id} {user.nickname}</strong><span>{user.email}</span><small>가입 {dateTime(user.created_at)}{isSuspended(user) ? " · 정지 중" : ""}</small></button>)}</div>}
          <div className="pagination"><button className="secondary-button" disabled={offset === 0 || loading} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>이전</button><span className="muted small">{Math.floor(offset / PAGE_SIZE) + 1} 페이지</span><button className="secondary-button" disabled={users.length < PAGE_SIZE || loading || offset + PAGE_SIZE > 10000} onClick={() => setOffset(offset + PAGE_SIZE)}>다음</button></div>
        </section>
        <section className="user-detail-panel">
          {!selected ? <p className="empty-state">사용자를 선택하면 댓글과 계정 상태를 볼 수 있습니다.</p> : <>
            <div className="section-heading"><div><h2>{selected.nickname} <span className="muted">#{selected.id}</span></h2><p className="muted small">{selected.email} · 가입 {dateTime(selected.created_at)}</p></div><span className={`badge ${isSuspended(selected) ? "hidden-badge" : "success-badge"}`}>{isSuspended(selected) ? "정지 중" : "정상"}</span></div>
            {isSuspended(selected) && <div className="suspension-summary"><strong>정지 사유</strong><span>{selected.suspension_reason || "사유 없음"}</span><small>{selected.suspended_until ? `해제 예정 ${dateTime(selected.suspended_until)}` : "종료일 미정"}</small></div>}
            {isSuspended(selected) ? <button className="secondary-button" onClick={() => void unsuspend()}>정지 해제</button> : <div className="suspend-form">
              <h3>계정 정지</h3><label>정지 사유 (선택, 최대 240자)<textarea rows={2} maxLength={240} value={reason} onChange={event => setReason(event.target.value)} /></label><label>정지 종료 시각 (선택)<input type="datetime-local" value={until} onChange={event => setUntil(event.target.value)} /></label>
              {validationErrors.length > 0 && <ul className="validation-list" role="alert">{validationErrors.map(message => <li key={message}>{message}</li>)}</ul>}
              <button className="danger-button" onClick={() => void suspend()}>사용자 정지</button>
            </div>}
            <div className="user-comments"><div className="section-heading"><h3>최근 댓글</h3><span className="muted small">최근 최대 100개</span></div>{selected.comments.length === 0 ? <p className="muted small">작성한 댓글이 없습니다.</p> : selected.comments.map(comment => <article className="user-comment" key={comment.id}><div className="comment-meta"><strong>댓글 #{comment.id}</strong><time>{dateTime(comment.created_at)}</time>{comment.admin_hidden_at !== null && <span className="badge hidden-badge">숨김</span>}{comment.deleted_at !== null && <span className="badge">삭제됨</span>}</div><p>{comment.body || "(내용 없음)"}</p></article>)}</div>
          </>}
        </section>
      </div>
    </section>
  );
}
