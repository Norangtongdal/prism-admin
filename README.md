# Prism Admin

Private admin interface for Prism, deployed as a Cloudflare Worker at `https://aprism.bdev.io`. Hono owns login/session handling and proxies authenticated `/api/admin/*` requests through a Service Binding to `prism-api`; React/Vite provides comment moderation and team-issue management screens.

## Local development

Requirements: Node.js compatible with Vite 8 and npm.

```sh
npm ci
cp .dev.vars.example .dev.vars
# Replace all three values in .dev.vars with local-only values.
npm run dev
```

The Worker reads these values only from Cloudflare Worker secrets at runtime; `.dev.vars` is ignored and must never be committed:

| Name | Purpose |
| --- | --- |
| `ADMIN_PASSWORD` | Password entered on the admin login screen |
| `SESSION_SECRET` | HMAC key for signed, 12-hour session cookies |
| `ADMIN_TOKEN` | Server-to-server bearer token expected by prism-api |

If any of `ADMIN_PASSWORD`, `SESSION_SECRET`, or `ADMIN_TOKEN` is missing, login fails closed with `503 login_disabled`; the authenticated proxy also returns `503` if its token is unavailable.

## Admin API and screens

`/api/admin/*` requires a valid signed session cookie and maps its suffix to `/admin/api/*` on the `PRISM_API` Service Binding. The proxy removes browser `Cookie` and `Authorization` headers, injects the `ADMIN_TOKEN` bearer credential, and forwards request/response status and body.

The 댓글 관리 screen lists recent or reported comments, pages through results, displays report reasons/notes and hidden status, and confirms hide, unhide, and delete actions. The 이슈 등록 screen lists, creates, and edits team issues with full replacement, dynamic thought chips and sources, and client validation aligned with the API limits. Image attribution is editable for administrators but is not displayed by the public app.

The 운영 지표 screen (`src/client/overview-screen.tsx`, demo alignment 2026-12-10) shows users, recent activity, the per-issue step funnel, the step-1 choice distribution, draft source/form, comment provenance and the latest opinion-map groups. It reads `GET /admin/api/overview`, can drop a cached map with `POST /admin/api/issues/{id}/regenerate-map`, and downloads `GET /admin/api/export?table=participants|comments|thoughts|events|users`.

The Service Binding routes are `GET /admin/api/comments?status=recent|reported&limit=50&offset=0`, `POST /admin/api/comments/{id}/hide`, `POST /admin/api/comments/{id}/unhide`, `DELETE /admin/api/comments/{id}`, `GET|POST /admin/api/issues`, and `GET|PUT /admin/api/issues/{id}`. Hide, unhide, and delete carry an empty JSON object from the browser to satisfy the mutation content-type guard; the API ignores those bodies. Issue writes send the complete issue document, including category, title, summary, body, paired image URL/attribution, thought chips, and 1–8 distinct sources.

Mutating API requests require `Content-Type: application/json`. The session cookie is HttpOnly, Secure, SameSite=Strict, scoped to `/`, and expires after 12 hours. API responses are no-store; CSP and other browser security headers are set for Worker and static asset responses.

## Authored thought flow (DEC-261202-feedback-round)

The team issue editor has an optional 생각 정리 질문 흐름 section. It takes JSON in the API's `thought_flow` shape. 예시 불러오기 loads the booth AI 부정행위 flow, and the client validates the JSON before saving. While it is set, the app's 내 생각 정리 serves this flow instead of AI-generated steps. Leaving it empty keeps AI generation. New team issues offer only the active categories: 사회, 과학·기술, 교육.

## Extended admin screens (local feature branch)

`feat/admin-extended` adds the 대시보드, 신고 처리, 사용자 관리, 수집 이슈, 팀 이슈 게시, 공지사항, and 관리 작업 기록 screens. The dashboard is the default landing screen. User suspension reasons and optional expiry timestamps are sent as Unix seconds; the audit actor remains `ADMIN`. Team issues are created as drafts. Notice pin-limit conflicts are shown as a Korean maximum-three message.

These screens use the API contract on `prism-api` branch `feat/admin-extended`. They are not included in the deployed `develop` build yet: use requires deploying that API change and applying migration `0024_admin_extended.sql` before publishing this admin branch. Public app display of API notices is handled by the separate `prism-app` workstream.

## Issue entry QR codes

The QR 코드 생성 screen builds `https://wprism.bdev.io/?issue=<id>` entirely in the browser. It can be opened directly from each crawled-issue row or used as a standalone tool by entering a positive safe integer issue ID. The generated PNG can be downloaded with an issue-specific filename or its URL copied. QR generation uses the `qrcode` package; no third-party QR service receives issue IDs.

## Checks

```sh
npm run typecheck
npm test
npm run build
```

## Go live

1. Create the private GitHub repository and push the local repository after reviewing the staged scaffold:

   ```sh
   gh repo create Norangtongdal/prism-admin --private
   ```

2. From this repository, set the three Worker secrets. Use unique strong values; set the same `ADMIN_TOKEN` in prism-api's Worker secret through its separately authorized release workflow:

   ```sh
   npx wrangler secret put ADMIN_PASSWORD
   npx wrangler secret put SESSION_SECRET
   npx wrangler secret put ADMIN_TOKEN
   ```

3. Confirm the `prism-api` Worker is available as a Service Binding in this Cloudflare account and that the `aprism.bdev.io` custom domain is ready.
4. Deploy only after explicit approval for the production deployment:

   ```sh
   npm run deploy
   ```

## Production rollout (2026-11-23)

The private repository is `https://github.com/Norangtongdal/prism-admin` with `main` as its default branch. Both `main` and `develop` were pushed. Worker `prism-admin` is deployed to the `aprism.bdev.io` custom domain.

Worker secrets `ADMIN_TOKEN`, `ADMIN_PASSWORD`, and `SESSION_SECRET` are configured. Secret values are intentionally not recorded here.

Read-only production smoke checks passed after deployment:

| Request | Result |
| --- | --- |
| `GET /` | 200; SPA shell and CSP present |
| `GET /api/session` without cookie | 200; `authenticated: false` |
| `POST /api/login` with incorrect password | 401 |
| `POST /api/login` with stored password | 200; signed session cookie received |
| `GET /api/session` with session cookie | 200; `authenticated: true` |
| `GET /api/admin/issues` without cookie | 401 |
| `GET /api/admin/issues` with session | 200; JSON `items` array |
| `GET /api/admin/comments?status=reported` with session | 200; JSON `items` array |

Smoke checks did not create or modify comments or issues.
