import { useCallback, useEffect, useState } from "react";
import { ACTIVE_CATEGORIES, adminRequest, validateTeamIssue, type TeamIssue, type TeamIssueInput, type TeamSource } from "./admin-api";

const emptySource = (): TeamSource => ({ provider: "", title: "", published_at: "", url: "", attribution: "" });
const dateTimeInputValue = (value: string): string => {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
};
const emptyIssue = (): TeamIssueInput => ({
  category: ACTIVE_CATEGORIES[0], title: "", summary: "", body: "", image_url: null, image_attribution: null,
  thought_chips: { important: [], opposing_concerns: [] }, sources: [emptySource()],
});

function asInput(issue: TeamIssue): TeamIssueInput {
  return {
    category: issue.category, title: issue.title, summary: issue.summary, body: issue.body,
    image_url: issue.image_url, image_attribution: issue.image_attribution,
    thought_chips: issue.thought_chips, sources: issue.sources.map(({ article_id: _articleId, ...source }) => source),
  };
}

export function IssuesScreen() {
  const [issues, setIssues] = useState<TeamIssue[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [form, setForm] = useState<TeamIssueInput>(emptyIssue);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [validationErrors, setValidationErrors] = useState<string[]>([]);

  const loadIssues = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await adminRequest<{ items: TeamIssue[] }>("/issues");
      setIssues(result.items);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "이슈 목록을 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadIssues(); }, [loadIssues]);

  function startCreate() {
    setSelectedId(null);
    setForm(emptyIssue());
    setValidationErrors([]);
    setError("");
  }

  async function startEdit(id: number) {
    setError("");
    try {
      const result = await adminRequest<{ item: TeamIssue }>(`/issues/${id}`);
      setSelectedId(id);
      setForm(asInput(result.item));
      setValidationErrors([]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "이슈를 불러오지 못했습니다.");
    }
  }

  function update<K extends keyof TeamIssueInput>(key: K, value: TeamIssueInput[K]) {
    setForm(current => ({ ...current, [key]: value }));
  }

  function updateChipList(key: "important" | "opposing_concerns", index: number, value: string) {
    const chips = [...form.thought_chips[key]];
    chips[index] = value;
    update("thought_chips", { ...form.thought_chips, [key]: chips });
  }

  function updateSource(index: number, key: keyof TeamSource, value: string) {
    const sources = form.sources.map((source, sourceIndex) => sourceIndex === index ? { ...source, [key]: value } : source);
    update("sources", sources);
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const errors = validateTeamIssue(form);
    setValidationErrors(errors);
    setError("");
    if (errors.length > 0) return;
    setSaving(true);
    try {
      const method = selectedId === null ? "POST" : "PUT";
      const path = selectedId === null ? "/issues" : `/issues/${selectedId}`;
      await adminRequest<{ item: TeamIssue }>(path, {
        method,
        body: JSON.stringify(selectedId === null ? { ...form, status: "draft" } : form),
      });
      startCreate();
      await loadIssues();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "이슈 저장에 실패했습니다.");
    } finally {
      setSaving(false);
    }
  }

  async function setPublication(issue: TeamIssue) {
    const action = issue.status === "published" ? "unpublish" : "publish";
    const label = action === "publish" ? "게시" : "내리기";
    if (!window.confirm(`“${issue.title}” 팀 이슈를 ${label}하시겠습니까?`)) return;
    setError("");
    try {
      await adminRequest(`/issues/${issue.id}/${action}`, { method: "POST", body: "{}" });
      await loadIssues();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : `이슈 ${label}에 실패했습니다.`);
    }
  }

  async function remove(issue: TeamIssue) {
    if (!window.confirm(`“${issue.title}” 팀 이슈와 연결된 출처를 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.`)) return;
    setError("");
    try {
      await adminRequest(`/issues/${issue.id}`, { method: "DELETE", body: "{}" });
      if (selectedId === issue.id) startCreate();
      await loadIssues();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "이슈 삭제에 실패했습니다.");
    }
  }

  return (
    <section className="screen issues-screen">
      <div className="screen-intro"><p className="muted">팀 이슈를 등록하고 기존 내용을 수정합니다. 이미지 출처 표기는 관리자 전용이며 앱에는 노출되지 않습니다.</p></div>
      {error && <p className="error-banner" role="alert">{error}</p>}
      <div className="issue-columns">
        <section className="issue-list-panel">
          <div className="section-heading"><h2>등록된 이슈</h2><button className="primary-button compact" onClick={startCreate}>새 이슈</button></div>
          {loading ? <p className="empty-state">목록을 불러오는 중…</p> : issues.length === 0 ? <p className="empty-state">등록된 이슈가 없습니다.</p> : (
            <div className="issue-list">{issues.map(issue => <article className={`issue-list-item-wrap ${selectedId === issue.id ? "selected" : ""}`} key={issue.id}>
              <button className="issue-list-item" onClick={() => void startEdit(issue.id)}><span className="issue-badges"><span className="category-pill">{issue.category}</span><span className={`badge ${issue.status === "published" ? "success-badge" : ""}`}>{issue.status === "published" ? "게시됨" : "초안"}</span></span><strong>{issue.title}</strong><span className="muted small">수정 {new Date(issue.updated_at * 1000).toLocaleDateString("ko-KR")}</span></button>
              <div className="issue-list-actions"><button className="text-button" onClick={() => void setPublication(issue)}>{issue.status === "published" ? "게시 내리기" : "게시"}</button><button className="text-button danger-text" onClick={() => void remove(issue)}>삭제</button></div>
            </article>)}</div>
          )}
        </section>

        <form className="issue-form" onSubmit={event => void save(event)}>
          <div className="section-heading"><div><h2>{selectedId === null ? "이슈 작성" : `이슈 수정 · #${selectedId}`}</h2><p className="muted small">전체 항목을 제출해 내용을 저장합니다.</p></div>{selectedId !== null && <button type="button" className="secondary-button" onClick={startCreate}>새로 작성</button>}</div>
          <label>카테고리<select value={form.category} onChange={event => update("category", event.target.value as TeamIssueInput["category"])}>{[...ACTIVE_CATEGORIES, ...((ACTIVE_CATEGORIES as readonly string[]).includes(form.category) ? [] : [form.category])].map(category => <option key={category} value={category}>{category}</option>)}</select></label>
          <label>제목 <span className="field-limit">최대 160자</span><input value={form.title} maxLength={160} onChange={event => update("title", event.target.value)} required /></label>
          <label>요약 <span className="field-limit">최대 1,000자</span><textarea rows={3} value={form.summary} maxLength={1000} onChange={event => update("summary", event.target.value)} required /></label>
          <label>본문 <span className="field-limit">최대 32,000자</span><textarea rows={7} value={form.body} maxLength={32000} onChange={event => update("body", event.target.value)} required /></label>
          <fieldset><legend>이미지 (선택)</legend>
            <label>이미지 URL<input type="url" value={form.image_url ?? ""} onChange={event => update("image_url", event.target.value || null)} placeholder="https://…" /></label>
            <label>이미지 출처 표기 <span className="field-limit">최대 240자 · 앱에는 표시되지 않음</span><input value={form.image_attribution ?? ""} maxLength={240} onChange={event => update("image_attribution", event.target.value || null)} /></label>
          </fieldset>
          <fieldset><legend>생각할 점</legend>
            {(["important", "opposing_concerns"] as const).map((key, keyIndex) => <div className="dynamic-group" key={key}>
              <div className="subsection-heading"><strong>{keyIndex === 0 ? "중요한 점" : "반대 측 우려"}</strong><button type="button" className="text-button" disabled={form.thought_chips[key].length >= 8} onClick={() => update("thought_chips", { ...form.thought_chips, [key]: [...form.thought_chips[key], ""] })}>＋ 항목 추가</button></div>
              {form.thought_chips[key].map((chip, index) => <div className="input-row" key={`${key}-${index}`}><input value={chip} maxLength={120} aria-label={`${keyIndex === 0 ? "중요한 점" : "반대 측 우려"} ${index + 1}`} onChange={event => updateChipList(key, index, event.target.value)} /><button type="button" className="remove-button" aria-label="항목 삭제" onClick={() => update("thought_chips", { ...form.thought_chips, [key]: form.thought_chips[key].filter((_, itemIndex) => itemIndex !== index) })}>×</button></div>)}
            </div>)}
          </fieldset>
          <fieldset><legend>출처 (1~8개)</legend>
            {form.sources.map((source, index) => <div className="source-editor" key={index}>
              <div className="subsection-heading"><strong>출처 {index + 1}</strong>{form.sources.length > 1 && <button type="button" className="text-button danger-text" onClick={() => update("sources", form.sources.filter((_, itemIndex) => itemIndex !== index))}>삭제</button>}</div>
              <label>제공자 <span className="field-limit">최대 80자</span><input value={source.provider} maxLength={80} onChange={event => updateSource(index, "provider", event.target.value)} required /></label>
              <label>제목 <span className="field-limit">최대 300자</span><input value={source.title} maxLength={300} onChange={event => updateSource(index, "title", event.target.value)} required /></label>
              <label>발행 시각<input type="datetime-local" value={dateTimeInputValue(source.published_at)} onChange={event => updateSource(index, "published_at", event.target.value ? new Date(event.target.value).toISOString() : "")} required /></label>
              <label>URL<input type="url" value={source.url} onChange={event => updateSource(index, "url", event.target.value)} required /></label>
              <label>출처 표기 <span className="field-limit">최대 240자</span><input value={source.attribution} maxLength={240} onChange={event => updateSource(index, "attribution", event.target.value)} required /></label>
            </div>)}
            <button type="button" className="secondary-button" disabled={form.sources.length >= 8} onClick={() => update("sources", [...form.sources, emptySource()])}>＋ 출처 추가</button>
          </fieldset>
          {validationErrors.length > 0 && <ul className="validation-list" role="alert">{validationErrors.map((message, index) => <li key={`${index}-${message}`}>{message}</li>)}</ul>}
          <button type="submit" className="primary-button" disabled={saving}>{saving ? "저장 중…" : selectedId === null ? "이슈 등록" : "변경 사항 저장"}</button>
        </form>
      </div>
    </section>
  );
}
