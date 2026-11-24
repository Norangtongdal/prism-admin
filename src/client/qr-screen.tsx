import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { issueEntryUrl, parseIssueId } from "./qr-code";
import "./qr-screen.css";

interface QrScreenProps {
  initialIssueId?: number | null;
}

export function QrScreen({ initialIssueId = null }: QrScreenProps) {
  const [input, setInput] = useState(initialIssueId === null ? "" : String(initialIssueId));
  const [issueId, setIssueId] = useState<number | null>(initialIssueId);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const entryUrl = issueId === null ? null : issueEntryUrl(issueId);

  useEffect(() => {
    if (!entryUrl) {
      setQrDataUrl("");
      return;
    }
    let active = true;
    setError("");
    void QRCode.toDataURL(entryUrl, {
      errorCorrectionLevel: "M",
      margin: 4,
      width: 512,
      type: "image/png",
    }).then(
      (dataUrl) => {
        if (active) setQrDataUrl(dataUrl);
      },
      () => {
        if (active) setError("QR 코드를 생성하지 못했습니다. 다시 시도해 주세요.");
      },
    );
    return () => {
      active = false;
    };
  }, [entryUrl]);

  function generate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = parseIssueId(input);
    setCopied(false);
    if (parsed === null) {
      setIssueId(null);
      setQrDataUrl("");
      setError("이슈 ID는 1 이상의 정수로 입력해 주세요.");
      return;
    }
    setError("");
    setIssueId(parsed);
  }

  async function copyUrl() {
    if (!entryUrl) return;
    try {
      await navigator.clipboard.writeText(entryUrl);
      setCopied(true);
    } catch {
      setError("URL을 복사하지 못했습니다. 주소를 직접 선택해 복사해 주세요.");
    }
  }

  return (
    <section className="screen qr-screen">
      <div className="screen-intro">
        <p className="muted">이슈 ID로 행사·부스에서 사용할 웹 브리핑 QR 코드를 만듭니다.</p>
      </div>
      <form className="qr-issue-form" onSubmit={generate}>
        <label htmlFor="qr-issue-id">이슈 ID</label>
        <input
          id="qr-issue-id"
          aria-label="이슈 ID"
          inputMode="numeric"
          pattern="[0-9]*"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="예: 7632"
        />
        <button className="primary-button compact" type="submit">QR 생성</button>
      </form>
      {error && <p className="error-banner" role="alert">{error}</p>}
      {entryUrl && (
        <article className="qr-result">
          <div className="qr-image-frame">
            {qrDataUrl
              ? <img src={qrDataUrl} alt={`이슈 ${issueId} 웹 브리핑 QR 코드`} />
              : <span className="muted small">QR 코드를 생성하는 중…</span>}
          </div>
          <div className="qr-result-details">
            <h2>이슈 #{issueId} QR 코드</h2>
            <p className="muted">스캔하면 웹에서 해당 이슈 브리핑을 엽니다.</p>
            <label htmlFor="qr-entry-url">연결 주소</label>
            <input id="qr-entry-url" className="qr-url-input" readOnly value={entryUrl} onFocus={(event) => event.currentTarget.select()} />
            <div className="qr-result-actions">
              <button className="secondary-button" type="button" onClick={() => void copyUrl()}>{copied ? "복사 완료" : "URL 복사"}</button>
              <a
                className={`primary-button compact ${qrDataUrl ? "" : "disabled-link"}`}
                href={qrDataUrl || undefined}
                download={`prism-issue-${issueId}-qr.png`}
                aria-disabled={!qrDataUrl}
              >
                PNG 다운로드
              </a>
            </div>
          </div>
        </article>
      )}
    </section>
  );
}
