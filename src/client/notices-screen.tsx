import { useCallback, useEffect, useState } from "react";
import { adminRequest, validateNoticeInput, type AdminNotice, type AdminNoticeInput } from "./admin-api";

const blankNotice = (): AdminNoticeInput => ({ title: "", body: "", published: false, pinned: false });

export function NoticesScreen() {
  const [notices, setNotices] = useState<AdminNotice[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [form, setForm] = useState<AdminNoticeInput>(blankNotice);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [validationErrors, setValidationErrors] = useState<string[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setNotices((await adminRequest<{ items: AdminNotice[] }>("/notices")).items);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "공지사항을 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  function create() {
    setSelectedId(null);
    setForm(blankNotice());
    setValidationErrors([]);
    setError("");
  }

  function edit(notice: AdminNotice) {
    setSelectedId(notice.id);
    setForm({ title: notice.title, body: notice.body, published: notice.published === 1, pinned: notice.pinned === 1 });
    setValidationErrors([]);
    setError("");
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const errors = validateNoticeInput(form);
    setValidationErrors(errors);
    setError("");
    if (errors.length) return;
    setSaving(true);
    try {
      const isNew = selectedId === null;
      const path = isNew ? "/notices" : `/notices/${selectedId}`;
      await adminRequest<{ item: AdminNotice }>(path, { method: isNew ? "POST" : "PUT", body: JSON.stringify(form) });
      create();
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "공지사항 저장에 실패했습니다.");
    } finally {
      setSaving(false);
    }
  }

  async function remove(notice: AdminNotice) {
    if (!window.confirm(`“${notice.title}” 공지를 삭제하시겠습니까? 삭제 후 복구할 수 없습니다.`)) return;
    setError("");
    try {
      await adminRequest(`/notices/${notice.id}`, { method: "DELETE", body: "{}" });
      if (selectedId === notice.id) create();
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "공지사항 삭제에 실패했습니다.");
    }
  }

  return (
    <section className="screen">
      <div className="screen-intro"><p className="muted">API 공지사항을 작성하고 게시 상태와 고정 여부를 관리합니다. 앱에서 공지를 표시하려면 해당 앱 연동이 필요합니다.</p></div>
      {error && <p className="error-banner" role="alert">{error}</p>}
      <div className="issue-columns notice-columns">
        <section className="issue-list-panel">
          <div className="section-heading"><h2>공지 목록</h2><button className="primary-button compact" onClick={create}>새 공지</button></div>
          {loading ? <p className="empty-state">공지를 불러오는 중…</p> : notices.length === 0 ? <p className="empty-state">등록된 공지가 없습니다.</p> : <div className="issue-list">{notices.map(notice => <div className={`notice-list-item ${selectedId === notice.id ? "selected" : ""}`} key={notice.id}><button className="notice-select" onClick={() => edit(notice)}><span className="issue-badges">{notice.published === 1 ? <span className="badge success-badge">게시</span> : <span className="badge">초안</span>}{notice.pinned === 1 && <span className="badge pin-badge">고정</span>}</span><strong>{notice.title}</strong><small className="muted">수정 {new Date(notice.updated_at * 1000).toLocaleDateString("ko-KR")}</small></button><button className="text-button danger-text" onClick={() => void remove(notice)}>삭제</button></div>)}</div>}
        </section>
        <form className="issue-form" onSubmit={event => void save(event)}>
          <div className="section-heading"><div><h2>{selectedId === null ? "공지 작성" : `공지 수정 · #${selectedId}`}</h2><p className="muted small">제목은 최대 120자, 내용은 최대 10,000자입니다.</p></div>{selectedId !== null && <button type="button" className="secondary-button" onClick={create}>새로 작성</button>}</div>
          <label>제목<input maxLength={120} value={form.title} onChange={event => setForm(current => ({ ...current, title: event.target.value }))} required /></label>
          <label>내용<textarea rows={12} maxLength={10000} value={form.body} onChange={event => setForm(current => ({ ...current, body: event.target.value }))} required /></label>
          <label className="check-row"><input type="checkbox" checked={form.published} onChange={event => setForm(current => ({ ...current, published: event.target.checked }))} />게시</label>
          <label className="check-row"><input type="checkbox" checked={form.pinned} onChange={event => setForm(current => ({ ...current, pinned: event.target.checked }))} />고정 (최대 3개)</label>
          {validationErrors.length > 0 && <ul className="validation-list" role="alert">{validationErrors.map(message => <li key={message}>{message}</li>)}</ul>}
          <button className="primary-button" disabled={saving}>{saving ? "저장 중…" : selectedId === null ? "공지 등록" : "변경 사항 저장"}</button>
        </form>
      </div>
    </section>
  );
}
