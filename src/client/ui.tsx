import { useEffect, useState } from "react";

type AuthState = "loading" | "logged-out" | "logged-in";

async function readSession(): Promise<boolean> {
  const response = await fetch("/api/session", { credentials: "same-origin" });
  if (!response.ok) return false;
  const data: unknown = await response.json();
  return Boolean(data && typeof data === "object" && "authenticated" in data && data.authenticated === true);
}

export function AdminApp() {
  const [auth, setAuth] = useState<AuthState>("loading");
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
          <a className="nav-item active" href="#comments"><span aria-hidden="true">▤</span>댓글 관리</a>
          <a className="nav-item" href="#issues"><span aria-hidden="true">＋</span>이슈 등록</a>
        </nav>
        <div className="sidebar-footer"><span className="status-dot" />관리자 세션 활성</div>
      </aside>
      <main className="main-panel">
        <header className="topbar"><div><p className="eyebrow">WORKSPACE</p><h1>관리자 대시보드</h1></div><button className="logout-button" onClick={() => void logout()}>로그아웃</button></header>
        <section className="welcome-card">
          <p className="eyebrow">PRISM CONTENT TOOLS</p>
          <h2>관리 도구를 준비하고 있습니다.</h2>
          <p className="muted">댓글 관리와 이슈 등록 화면은 API 연결 규격이 확정되면 제공됩니다.</p>
        </section>
        <section className="placeholder-grid" aria-label="관리 기능">
          <article className="placeholder-card" id="comments"><span className="card-icon">▤</span><h3>댓글 관리</h3><p>신고된 댓글과 최근 댓글을 확인하고 관리합니다.</p><span className="coming-soon">화면 준비 중</span></article>
          <article className="placeholder-card" id="issues"><span className="card-icon issue-icon">＋</span><h3>이슈 등록</h3><p>팀 이슈를 만들고 등록된 이슈를 관리합니다.</p><span className="coming-soon">화면 준비 중</span></article>
        </section>
      </main>
    </div>
  );
}
