import { useCallback, useEffect, useState } from "react";
import { ACTIVE_CATEGORIES, adminRequest, saveTeamIssue, teamIssueToInput, validateTeamIssue, type TeamIssue, type TeamIssueInput, type TeamSource } from "./admin-api";
import { parseThoughtFlowText, STEP1_UNSURE } from "./thought-flow";
import { currentAuthoredBriefing, parseAuthoredBriefingText } from "./authored-briefing";
import flowExample from "./thought-flow-example.json";

const emptySource = (): TeamSource => ({ provider: "", title: "", published_at: "", url: "", attribution: "" });
const dateTimeInputValue = (value: string): string => {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
};
const emptyIssue = (): TeamIssueInput => ({
  category: ACTIVE_CATEGORIES[0], title: "", summary: "", body: "", image_url: null, image_attribution: null,
  thought_chips: { important: [], opposing_concerns: [] }, thought_flow: null, authored_briefing: null, related_video: null, sources: [emptySource()],
});
const flowText = (issue: TeamIssueInput): string => issue.thought_flow ? JSON.stringify(issue.thought_flow, null, 2) : "";
const briefingText = (issue: TeamIssueInput): string => issue.authored_briefing ? JSON.stringify(issue.authored_briefing, null, 2) : "";

export function IssuesScreen() {
  const [issues, setIssues] = useState<TeamIssue[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [form, setForm] = useState<TeamIssueInput>(emptyIssue);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [flowDraft, setFlowDraft] = useState("");
  const flowPreview = parseThoughtFlowText(flowDraft);
  const [briefingDraft, setBriefingDraft] = useState("");
  const [loadedIssue, setLoadedIssue] = useState<TeamIssue | null>(null);
  const briefingPreview = parseAuthoredBriefingText(briefingDraft);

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
    setFlowDraft("");
    setBriefingDraft("");
    setLoadedIssue(null);
    setValidationErrors([]);
    setError("");
  }

  async function startEdit(id: number) {
    setError("");
    try {
      const result = await adminRequest<{ item: TeamIssue }>(`/issues/${id}`);
      const input = teamIssueToInput(result.item);
      setSelectedId(id);
      setForm(input);
      setFlowDraft(flowText(input));
      setBriefingDraft(briefingText(input));
      setLoadedIssue(result.item);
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
    const flow = parseThoughtFlowText(flowDraft);
    const authored = parseAuthoredBriefingText(briefingDraft);
    const errors = [...validateTeamIssue(form), ...flow.errors, ...authored.errors];
    setValidationErrors(errors);
    setError("");
    if (errors.length > 0) return;
    const payload = { ...form, thought_flow: flow.flow, authored_briefing: authored.briefing };
    setSaving(true);
    try {
      await saveTeamIssue(selectedId, payload);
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
          <fieldset><legend>관련 영상 (선택)</legend>
            <p className="muted small">게시된 이슈의 브리핑에 HTTPS 영상 링크를 표시합니다. 썸네일은 img1.daumcdn.net 또는 t1.daumcdn.net의 HTTPS 주소만 쓸 수 있습니다. 영상 링크를 지우고 저장하면 영상이 사라집니다.</p>
            <label>영상 페이지 URL<input type="url" maxLength={2048} value={form.related_video?.video_url ?? ""} onChange={event => {
              const videoUrl = event.target.value.trim();
              update("related_video", videoUrl ? { video_url: videoUrl, thumbnail_url: form.related_video?.thumbnail_url ?? null } : null);
            }} placeholder="https://…" /></label>
            <label>영상 썸네일 URL (선택)<input type="url" maxLength={2048} disabled={!form.related_video} value={form.related_video?.thumbnail_url ?? ""} onChange={event => {
              if (form.related_video) update("related_video", { ...form.related_video, thumbnail_url: event.target.value.trim() || null });
            }} placeholder="https://…" /></label>
          </fieldset>
          <fieldset><legend>생각할 점</legend>
            {(["important", "opposing_concerns"] as const).map((key, keyIndex) => <div className="dynamic-group" key={key}>
              <div className="subsection-heading"><strong>{keyIndex === 0 ? "중요한 점" : "반대 측 우려"}</strong><button type="button" className="text-button" disabled={form.thought_chips[key].length >= 8} onClick={() => update("thought_chips", { ...form.thought_chips, [key]: [...form.thought_chips[key], ""] })}>＋ 항목 추가</button></div>
              {form.thought_chips[key].map((chip, index) => <div className="input-row" key={`${key}-${index}`}><input value={chip} maxLength={120} aria-label={`${keyIndex === 0 ? "중요한 점" : "반대 측 우려"} ${index + 1}`} onChange={event => updateChipList(key, index, event.target.value)} /><button type="button" className="remove-button" aria-label="항목 삭제" onClick={() => update("thought_chips", { ...form.thought_chips, [key]: form.thought_chips[key].filter((_, itemIndex) => itemIndex !== index) })}>×</button></div>)}
            </div>)}
          </fieldset>
          <fieldset><legend>생각 정리 질문 흐름 (선택)</legend>
            <p className="muted small">입력하면 앱의 내 생각 정리가 AI 대신 이 흐름을 그대로 씁니다. 비워 두면 AI가 질문을 만듭니다. 1단계 선택지 4개마다, 그리고 「{STEP1_UNSURE}」마다 2단계(질문·키워드 3개·생각할 단서 3개)를 쓰고, 2단계의 키워드·단서·「아직 모르겠어요」마다 3단계(질문·키워드 3개)를 씁니다. 「아직 모르겠어요」와 「직접 입력」 칩은 앱이 붙입니다.</p>
            <div className="input-row">
              <button type="button" className="secondary-button" onClick={() => setFlowDraft(JSON.stringify(flowExample, null, 2))}>예시 불러오기 (AI 부정행위 이슈)</button>
              <button type="button" className="text-button danger-text" disabled={!flowDraft} onClick={() => setFlowDraft("")}>비우기</button>
            </div>
            <label>질문 흐름 JSON<textarea className="code-textarea" rows={14} spellCheck={false} value={flowDraft} onChange={event => setFlowDraft(event.target.value)} placeholder="비워 두면 AI가 질문을 만듭니다." /></label>
            {flowDraft.trim() && (flowPreview.errors.length
              ? <ul className="validation-list">{flowPreview.errors.slice(0, 6).map((message, index) => <li key={`${index}-${message}`}>{message}</li>)}{flowPreview.errors.length > 6 && <li>외 {flowPreview.errors.length - 6}건</li>}</ul>
              : flowPreview.flow && <p className="muted small">✓ 1단계: {flowPreview.flow.question} · 선택지 {flowPreview.flow.issues.join(" / ")}</p>)}
          </fieldset>
          <fieldset><legend>브리핑 직접 편집 (선택)</legend>
            <p className="muted small">오늘의 질문(question), 영향(impacts), 30초 상황 정리(facts·fact_titles), 관련 기사·영상(related)을 직접 정합니다. 입력한 항목은 AI가 다시 만들어도 바뀌지 않고, null로 둔 항목은 AI가 만듭니다. related의 url은 이 이슈의 출처이거나 같은 분야의 공개 기사여야 하며, image_url은 썸네일, video_url은 영상 링크입니다. 요약·본문·출처를 바꾸면 이전 브리핑을 그대로 보여 주다가 새 브리핑이 만들어지면 AI 항목만 바뀝니다.</p>
            {loadedIssue?.briefing_stale_token && <p className="muted small">새 AI 브리핑을 기다리는 중입니다. 그동안 앱에는 이전 브리핑이 보입니다.</p>}
            <div className="input-row">
              <button type="button" className="secondary-button" disabled={!loadedIssue} onClick={() => loadedIssue && setBriefingDraft(JSON.stringify(currentAuthoredBriefing(loadedIssue.authored_briefing ?? null, loadedIssue.briefing_data), null, 2))}>현재 브리핑 불러오기</button>
              <button type="button" className="text-button danger-text" disabled={!briefingDraft} onClick={() => setBriefingDraft("")}>비우기</button>
            </div>
            <label>브리핑 JSON<textarea className="code-textarea" rows={14} spellCheck={false} value={briefingDraft} onChange={event => setBriefingDraft(event.target.value)} placeholder="비워 두면 모든 항목을 AI가 만듭니다." /></label>
            {briefingDraft.trim() && (briefingPreview.errors.length
              ? <ul className="validation-list">{briefingPreview.errors.slice(0, 6).map((message, index) => <li key={`${index}-${message}`}>{message}</li>)}{briefingPreview.errors.length > 6 && <li>외 {briefingPreview.errors.length - 6}건</li>}</ul>
              : briefingPreview.briefing && <p className="muted small">✓ 오늘의 질문: {briefingPreview.briefing.question ?? "AI"} · 영향 {briefingPreview.briefing.impacts?.length ?? "AI"} · 상황 정리 {briefingPreview.briefing.facts?.length ?? "AI"} · 관련 {briefingPreview.briefing.related?.length ?? "AI"}</p>)}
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
