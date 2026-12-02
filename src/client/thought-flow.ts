// 내 생각 정리 authored flow (prism-api DEC-261202-authored-thought-flow).
// The API is authoritative; this mirrors its rules so editors see errors
// before saving.
export interface AuthoredStep3 { question: string; keywords: string[] }
export interface AuthoredStep2 { question: string; keywords: string[]; clues: string[]; next: Record<string, AuthoredStep3> }
export interface AuthoredThoughtFlow {
  question: string;
  issues: string[];
  step2: Record<string, AuthoredStep2>;
  step3_clues: string[];
}

export const STEP1_UNSURE = "아직 잘 모르겠어요";
export const UNSURE = "아직 모르겠어요";
const RESERVED = [STEP1_UNSURE, UNSURE];

const len = (value: string) => Array.from(value.trim()).length;
const isText = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.trim().length > 0 && len(value) <= max;
const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

function checkQuestion(value: unknown, where: string, errors: string[]) {
  if (!isText(value, 120) || !value.trim().endsWith("?")) errors.push(`${where}: 질문은 1~120자이고 '?'로 끝나야 합니다.`);
}

function checkTriple(value: unknown, max: number, where: string, errors: string[]): string[] {
  if (!Array.isArray(value) || value.length !== 3 || !value.every(item => isText(item, max))) {
    errors.push(`${where}: 항목은 정확히 3개, 각 1~${max}자여야 합니다.`);
    return [];
  }
  const items = value.map(item => (item as string).trim());
  if (new Set(items).size !== 3) errors.push(`${where}: 항목이 서로 달라야 합니다.`);
  if (items.some(item => RESERVED.includes(item))) errors.push(`${where}: '아직 모르겠어요'는 앱이 붙이므로 넣지 마세요.`);
  return items;
}

/** Korean error messages for an authored flow; empty when it is valid. */
export function validateThoughtFlow(value: unknown): string[] {
  const errors: string[] = [];
  if (!isObject(value)) return ["질문 흐름은 JSON 객체여야 합니다."];
  const keys = Object.keys(value).sort().join(",");
  if (keys !== "issues,question,step2,step3_clues") errors.push("최상위 항목은 question, issues, step2, step3_clues 네 가지여야 합니다.");
  checkQuestion(value.question, "1단계", errors);
  const issues = Array.isArray(value.issues) ? value.issues : [];
  if (issues.length !== 4 || !issues.every(item => isText(item, 32))) errors.push("1단계 선택지(issues)는 정확히 4개, 각 1~32자여야 합니다.");
  else if (new Set(issues.map(item => (item as string).trim())).size !== 4) errors.push("1단계 선택지가 서로 달라야 합니다.");
  else if (issues.some(item => RESERVED.includes((item as string).trim()))) errors.push("1단계 선택지에 '아직 잘 모르겠어요'는 넣지 마세요. 앱이 붙입니다.");
  checkTriple(value.step3_clues, 64, "3단계 생각할 단서(step3_clues)", errors);
  if (!isObject(value.step2)) return [...errors, "step2는 1단계 선택지별 객체여야 합니다."];
  const step2 = value.step2;
  for (const branch of [...issues.map(item => String(item).trim()), STEP1_UNSURE]) {
    const s2 = step2[branch];
    const where = `2단계 「${branch}」`;
    if (!isObject(s2)) { errors.push(`${where}: 흐름이 없습니다.`); continue; }
    if (Object.keys(s2).sort().join(",") !== "clues,keywords,next,question") errors.push(`${where}: 항목은 question, keywords, clues, next 네 가지만 쓸 수 있습니다.`);
    checkQuestion(s2.question, where, errors);
    const keywords = checkTriple(s2.keywords, 32, `${where} 키워드`, errors);
    const clues = checkTriple(s2.clues, 64, `${where} 생각할 단서`, errors);
    if (!isObject(s2.next)) { errors.push(`${where}: next(3단계)가 없습니다.`); continue; }
    const allowedNext = [...keywords, ...clues, UNSURE];
    const strayNext = Object.keys(s2.next).filter(key => !allowedNext.includes(key.trim()));
    if (strayNext.length) errors.push(`${where}: next에 키워드·단서가 아닌 항목이 있습니다: ${strayNext.join(", ")}`);
    for (const key of allowedNext) {
      const s3 = s2.next[key];
      const at = `3단계 「${branch} → ${key}」`;
      if (!isObject(s3)) { errors.push(`${at}: 흐름이 없습니다.`); continue; }
      if (Object.keys(s3).sort().join(",") !== "keywords,question") errors.push(`${at}: 항목은 question, keywords 두 가지만 쓸 수 있습니다.`);
      checkQuestion(s3.question, at, errors);
      checkTriple(s3.keywords, 32, `${at} 키워드`, errors);
    }
  }
  const extra = Object.keys(step2).filter(key => ![...issues.map(item => String(item).trim()), STEP1_UNSURE].includes(key));
  if (extra.length) errors.push(`step2에 1단계 선택지가 아닌 항목이 있습니다: ${extra.join(", ")}`);
  return errors;
}

/** Parses the editor text: empty means "no authored flow" (AI generates steps). */
export function parseThoughtFlowText(text: string): { flow: AuthoredThoughtFlow | null; errors: string[] } {
  if (!text.trim()) return { flow: null, errors: [] };
  let value: unknown;
  try { value = JSON.parse(text); } catch { return { flow: null, errors: ["질문 흐름 JSON 형식이 올바르지 않습니다."] }; }
  const errors = validateThoughtFlow(value);
  return errors.length ? { flow: null, errors } : { flow: value as AuthoredThoughtFlow, errors };
}
