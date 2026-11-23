import { useEffect, useState } from "react";
import { CommentsScreen } from "./comments-screen";
import { IssuesScreen } from "./issues-screen";

type AuthState = "loading" | "logged-out" | "logged-in";
type Screen = "comments" | "issues";

async function readSession(): Promise<boolean> {
  const response = await fetch("/api/session", { credentials: "same-origin" });
  if (!response.ok) return false;
  const data: unknown = await response.json();
  return Boolean(data && typeof data === "object" && "authenticated" in data && data.authenticated === true);
}

export function AdminApp() {
  const [auth, setAuth] = useState<AuthState>("loading");
  const [screen, setScreen] = useState<Screen>("comments");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void readSession().then(isLoggedIn => setAuth(isLoggedIn ? "logged-in" : "logged-out"));
  }, []);

  async function login(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const password = new FormData(event.currentTarget).get("password");
    try {
      const response = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!response.ok) throw new Error(response.status === 503 ? "로그인 설정이 완료되지 않았습니다." : "비밀번호를 확인해 주세요.");
      setAuth("logged-in");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "로그인에 실패했습니다.");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    await fetch("/api/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    setAuth("logged-out");
  }

  if (auth === "loading") return <main className="loading">관리자 화면을 불러오는 중…</main>;
  if (auth === "logged-out") {
    return (
      <main className="login-shell">
        <form className="login-card" onSubmit={event => void login(event)}>
          <div className="brand-mark" aria-hidden="true">P</div>
          <p className="eyebrow">PRISM ADMIN</p>
          <h1>관리자 로그인</h1>
          <p className="muted">계속하려면 관리자 비밀번호를 입력해 주세요.</p>
          <label htmlFor="password">관리자 비밀번호</label>
          <input id="password" name="password" type="password" autoComplete="current-password" required />
          {error && <p className="error" role="alert">{error}</p>}
          <button className="primary-button" disabled={busy}>{busy ? "확인 중…" : "로그인"}</button>
        </form>
      </main>
    );
  }

  return (
    <div className="admin-layout">
      <aside className="sidebar">
        <a className="wordmark" href="/" aria-label="Prism 관리자 홈"><span className="brand-mark">P</span><span>Prism<span className="wordmark-light"> Admin</span></span></a>
        <p className="nav-label">관리</p>
        <nav aria-label="관리 메뉴">
          <button className={`nav-item ${screen === "comments" ? "active" : ""}`} onClick={() => setScreen("comments")}><span aria-hidden="true">▤</span>댓글 관리</button>
          <button className={`nav-item ${screen === "issues" ? "active" : ""}`} onClick={() => setScreen("issues")}><span aria-hidden="true">＋</span>이슈 등록</button>
        </nav>
        <div className="sidebar-footer"><span className="status-dot" />관리자 세션 활성</div>
      </aside>
      <main className="main-panel">
        <header className="topbar"><div><p className="eyebrow">WORKSPACE</p><h1>{screen === "comments" ? "댓글 관리" : "이슈 등록"}</h1></div><button className="logout-button" onClick={() => void logout()}>로그아웃</button></header>
        {screen === "comments" ? <CommentsScreen /> : <IssuesScreen />}
      </main>
    </div>
  );
}
