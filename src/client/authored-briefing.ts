// Authored team briefing fields (prism-api DEC-261209-team-briefing-authored-5d1e).
// The API is authoritative and also checks that each related URL is one of the
// issue's sources or a public article of the same category; this mirrors its
// shape and text rules so editors see errors before saving.
export interface AuthoredImpact { situation: string; change: string; worry: string; unknown: string }
export interface AuthoredRelatedRef { url: string; image_url: string | null; video_url: string | null }
export interface AuthoredBriefing {
  question: string | null;
  impacts: AuthoredImpact[] | null;
  facts: string[] | null;
  fact_titles: string[] | null;
  related: AuthoredRelatedRef[] | null;
}

const INPUT_KEYS = "fact_titles,facts,impacts,question,related";
const IMPACT_KEYS = "change,situation,unknown,worry";
const RELATED_KEYS = "image_url,url,video_url";

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
// Same as the API `text`: non-blank and at most `max` code points (untrimmed).
const isText = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.trim().length > 0 && Array.from(value).length <= max;

// Mirrors prism-api `sentences` (src/core/briefing.ts).
function sentences(value: string): number {
  const normalized = value
    .replace(/(?<=\d)\.(?=\d)/gu, "")
    .replace(/\b(?:[A-Za-z]\.){2,}(?=\s|$|[),;:\]])/gu, match => match.replaceAll(".", ""));
  return (normalized.match(/[.!?。！？](?:["'”’)]*)/gu) ?? []).length;
}
const haeyoSentence = (value: unknown, max: number): value is string =>
  isText(value, max) && sentences(value) === 1 && /요[.!?]$/u.test(value.trim());
const haeyoParagraph = (value: unknown, max: number): value is string => {
  const count = typeof value === "string" ? sentences(value) : 0;
  return isText(value, max) && count >= 1 && count <= 2 && /요[.!?]$/u.test(value.trim());
};
const isQuestion = (value: unknown): value is string =>
  isText(value, 160) && sentences(value) === 1 && (value.match(/\?/gu) ?? []).length === 1 && value.trim().endsWith("요?");
const isHttpUrl = (value: unknown): value is string => {
  if (!isText(value, 2048)) return false;
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password;
  } catch { return false; }
};

/** Korean error messages for the authored briefing object; empty when valid. */
export function validateAuthoredBriefing(value: unknown): string[] {
  if (!isObject(value)) return ["브리핑 직접 편집 값은 JSON 객체여야 합니다."];
  if (Object.keys(value).sort().join(",") !== INPUT_KEYS) return ["최상위 항목은 question, impacts, facts, fact_titles, related 다섯 가지여야 합니다. 쓰지 않는 항목은 null로 두세요."];
  const errors: string[] = [];
  if (value.question !== null && !isQuestion(value.question)) errors.push("오늘의 질문은 1~160자의 한 문장이어야 하고, 물음표는 하나만 쓰며 '요?'로 끝나야 합니다.");
  if (value.impacts !== null) {
    const impacts = value.impacts;
    if (!Array.isArray(impacts) || impacts.length < 3 || impacts.length > 4) errors.push("영향(impacts)은 3~4개여야 합니다.");
    else {
      const seen = new Set<string>();
      impacts.forEach((item, index) => {
        const ok = isObject(item) && Object.keys(item).sort().join(",") === IMPACT_KEYS && isText(item.situation, 32)
          && haeyoSentence(item.change, 240) && haeyoSentence(item.worry, 240) && haeyoSentence(item.unknown, 240);
        if (!ok) { errors.push(`영향 ${index + 1}번: situation(1~32자), change·worry·unknown(각각 '요.'로 끝나는 해요체 한 문장, 최대 240자) 네 항목만 쓸 수 있습니다.`); return; }
        const situation = (item.situation as string).trim();
        if (seen.has(situation)) errors.push(`영향 ${index + 1}번: 대상(situation)이 다른 항목과 겹칩니다.`);
        seen.add(situation);
      });
    }
  }
  const facts = value.facts;
  if (facts !== null) {
    if (!Array.isArray(facts) || facts.length < 1 || facts.length > 3) errors.push("30초 상황 정리(facts)는 1~3개여야 합니다.");
    else facts.forEach((item, index) => {
      if (!haeyoParagraph(item, 300)) errors.push(`30초 상황 정리 ${index + 1}번: 해요체 한두 문장(최대 300자)이고 '요.'로 끝나야 합니다.`);
    });
  }
  if (value.fact_titles !== null) {
    const titles = value.fact_titles;
    if (!Array.isArray(facts)) errors.push("소제목(fact_titles)은 30초 상황 정리(facts)를 직접 입력할 때만 쓸 수 있습니다.");
    else if (!Array.isArray(titles) || titles.length !== facts.length || !titles.every(item => isText(item, 60))) {
      errors.push("소제목(fact_titles)은 30초 상황 정리 항목 수와 같아야 하고, 각각 1~60자여야 합니다.");
    }
  }
  if (value.related !== null) {
    const related = value.related;
    if (!Array.isArray(related) || related.length > 8) errors.push("관련 기사·영상(related)은 최대 8개입니다.");
    else {
      const urls = new Set<string>();
      related.forEach((item, index) => {
        const where = `관련 기사·영상 ${index + 1}번`;
        if (!isObject(item) || Object.keys(item).sort().join(",") !== RELATED_KEYS) { errors.push(`${where}: url, image_url, video_url 세 항목만 쓸 수 있습니다.`); return; }
        if (!isHttpUrl(item.url)) errors.push(`${where}: url은 사용자 정보가 없는 HTTP(S) 주소여야 합니다(최대 2,048자).`);
        for (const key of ["image_url", "video_url"] as const) {
          if (!(item[key] === null || isHttpUrl(item[key]))) errors.push(`${where}: ${key}는 null이거나 사용자 정보가 없는 HTTP(S) 주소여야 합니다(최대 2,048자).`);
        }
        if (typeof item.url === "string" && urls.has(item.url)) errors.push(`${where}: 같은 url이 이미 있습니다.`);
        if (typeof item.url === "string") urls.add(item.url);
      });
    }
  }
  return errors;
}

/** Parses the editor text: empty means "nothing authored" (every field from AI). */
export function parseAuthoredBriefingText(text: string): { briefing: AuthoredBriefing | null; errors: string[] } {
  if (!text.trim()) return { briefing: null, errors: [] };
  let value: unknown;
  try { value = JSON.parse(text); } catch { return { briefing: null, errors: ["브리핑 직접 편집 JSON 형식이 올바르지 않습니다."] }; }
  const errors = validateAuthoredBriefing(value);
  return errors.length ? { briefing: null, errors } : { briefing: value as AuthoredBriefing, errors };
}

/**
 * Starting point for the editor: the stored overrides, with any field left to
 * AI filled from the briefing currently cached for the issue (`briefing_data`).
 * Only fields that pass the same rules are copied, so the result validates.
 */
export function currentAuthoredBriefing(authored: AuthoredBriefing | null, briefingData: string | null | undefined): AuthoredBriefing {
  let cached: Record<string, unknown> = {};
  try {
    const parsed: unknown = briefingData ? JSON.parse(briefingData) : null;
    if (isObject(parsed)) cached = parsed;
  } catch { /* An unreadable cache leaves the AI fields empty. */ }
  const pick = <T>(key: keyof AuthoredBriefing, value: unknown): T | null => {
    const candidate = { question: null, impacts: null, facts: null, fact_titles: null, related: null, [key]: value };
    return validateAuthoredBriefing(candidate).length === 0 ? value as T : null;
  };
  const relatedRefs = Array.isArray(cached.related)
    ? cached.related.filter(isObject).map(item => ({ url: item.url, image_url: item.image_url ?? null, video_url: item.video_url ?? null }))
    : null;
  const facts = authored?.facts ?? pick<string[]>("facts", cached.facts);
  const titles = authored?.facts ? authored.fact_titles
    : facts && Array.isArray(cached.fact_titles) && cached.fact_titles.length === facts.length && cached.fact_titles.every(item => isText(item, 60))
      ? cached.fact_titles as string[] : null;
  return {
    question: authored?.question ?? pick<string>("question", cached.question),
    impacts: authored?.impacts ?? pick<AuthoredImpact[]>("impacts", cached.impacts),
    facts,
    fact_titles: titles,
    related: authored?.related ?? pick<AuthoredRelatedRef[]>("related", relatedRefs),
  };
}
