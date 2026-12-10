# Prism Admin

[한국어](README.md)

Private admin interface for Prism, deployed as a Cloudflare Worker `prism-admin` at `https://aprism.bdev.io`. Hono handles login, sessions, and the `/api/admin/*` proxy; React/Vite renders the admin screens. Authenticated admin API requests reach `prism-api` through the `PRISM_API` Service Binding.

## Layout

| Path | Role |
| --- | --- |
| `src/worker.ts` | Hono app: login, session checks, admin API proxy, security headers |
| `src/auth.ts` | HMAC-SHA256 session signing and password comparison |
| `src/client/` | React screens, admin API client, input validation |
| `test/` | Vitest tests |
| `wrangler.jsonc` | Worker name, custom domain, Service Binding, built asset settings |

`wrangler.jsonc` enables the SPA fallback (`not_found_handling: "single-page-application"`) and sends only `/api/*` to the Worker first. The Worker uses the `nodejs_compat` flag and the 2026-11-23 compatibility date. Observability and traces are on.

## Screens

The sidebar switches screens. The first screen after login is 대시보드.

| Screen | What it does |
| --- | --- |
| 대시보드 (dashboard) | Today's signups, comments, and reports, open reports, crawled and team issue counts, this month's AI spend, and the last crawl/summary run |
| 운영 지표 (overview) | Total participants, activity in the last ten minutes, per-issue funnel, step-1 choice distribution, draft source/form, comment states, latest opinion map, CSV export |
| 신고 처리 (reports) | Open reports only. Closing one as processed or rejected removes it from the list |
| 사용자 관리 (users) | Search by ID, nickname, or email in pages of 50. Shows up to 100 recent comments and suspends or unsuspends an account with a reason and optional end time |
| 수집 이슈 (crawled issues) | Search by title. Hide/unhide, pin/unpin to the home top, schedule briefing regeneration, open the QR code |
| QR 코드 생성 (QR code) | Builds a web briefing QR code from an issue ID |
| 팀 이슈 (team issues) | List, create, edit, publish/unpublish, and delete team issues |
| 공지사항 (notices) | Create, edit, and delete API notices; manage published and pinned state. At most three notices can be pinned |
| 관리 작업 기록 (audit log) | Read-only audit log recorded under the actor `ADMIN` |
| 댓글 관리 (comments) | Recent or reported comments in pages of 50, with report reasons, notes, and hidden state. Hide, unhide, and delete ask for confirmation |

## Authentication and sessions

The Worker opens login only when all three secrets `ADMIN_PASSWORD`, `SESSION_SECRET`, and `ADMIN_TOKEN` are present. If one is missing, `POST /api/login` returns `503 login_disabled`. A wrong password returns `401 invalid_credentials`; a non-JSON body returns `400 invalid_input`.

The session cookie is named `prism_admin_session`. It carries a base64url-encoded `{ "exp": ... }` payload and an HMAC-SHA256 signature made with `SESSION_SECRET`. The cookie lasts 12 hours (`Max-Age=43200`) and is sent with `Path=/`, `HttpOnly`, `Secure`, and `SameSite=Strict`. `GET /api/session` returns `{ authenticated }`, and `POST /api/logout` expires the cookie immediately.

Password comparison hashes both values with SHA-256 and compares them in constant time.

## Admin API proxy

A request under `/api/admin/*` needs a valid session cookie; otherwise it gets `401 unauthorized`. The proxy keeps the suffix and sends the request to `/admin/api/*` on the `PRISM_API` binding. It removes the browser `Cookie` and `Authorization` headers, then adds `ADMIN_TOKEN` as a Bearer credential. Method, query, body, response status, and response body pass through unchanged. If `ADMIN_TOKEN` is empty, the proxy returns `503 admin_proxy_unavailable`.

`POST`, `PUT`, `PATCH`, and `DELETE` under `/api/*` require `Content-Type: application/json`; otherwise the Worker returns `415 json_required`. That is why screens send `{}` for actions with no body, such as hide, delete, and publish. The API ignores that body.

API responses carry `Cache-Control: no-store`. Every response sets CSP, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, and `X-Frame-Options: DENY`. Worker responses get these headers from `src/worker.ts`; built assets get the same ones from `public/_headers`. A path the Worker does not handle ends as `404 not_found` JSON.

## API routes

The browser calls `/api/admin/*`. After the proxy, the same suffix becomes `/admin/api/*` on `prism-api`.

| Path | Purpose |
| --- | --- |
| `GET /api/session` | Check session state |
| `POST /api/login` | Admin login |
| `POST /api/logout` | Logout |
| `GET /api/admin/dashboard` | Dashboard metrics |
| `GET /api/admin/overview` | Overview metrics |
| `POST /api/admin/issues/{id}/regenerate-map` | Drop the cached opinion map |
| `GET /api/admin/export?table=participants` | Participants CSV. `comments`, `thoughts`, `events`, and `users` use the same form |
| `GET /api/admin/comments?status=recent&limit=50&offset=0` | Comment list. `status=reported` returns reported comments |
| `POST /api/admin/comments/{id}/hide` | Hide a comment |
| `POST /api/admin/comments/{id}/unhide` | Unhide a comment |
| `DELETE /api/admin/comments/{id}` | Delete a comment |
| `GET /api/admin/reports?limit=50&offset=0` | Open report list |
| `POST /api/admin/reports/{id}/resolve` | Resolve a report as `processed` or `rejected` |
| `GET /api/admin/users?q=&limit=50&offset=0` | Search users |
| `GET /api/admin/users/{id}` | User detail with recent comments |
| `POST /api/admin/users/{id}/suspend` | Suspend an account |
| `POST /api/admin/users/{id}/unsuspend` | Lift a suspension |
| `GET /api/admin/crawled-issues?q=&limit=50&offset=0` | Crawled issue list |
| `POST /api/admin/crawled-issues/{id}/hide` | Hide a crawled issue. `unhide`, `pin`, `unpin`, and `regenerate-briefing` use the same form |
| `GET /api/admin/issues` | Team issue list |
| `POST /api/admin/issues` | Create a team issue as a draft |
| `GET /api/admin/issues/{id}` | Read a team issue |
| `PUT /api/admin/issues/{id}` | Replace the whole team issue |
| `DELETE /api/admin/issues/{id}` | Delete a team issue and its sources |
| `POST /api/admin/issues/{id}/publish` | Publish a team issue. `unpublish` takes it down |
| `GET /api/admin/notices` | Notice list |
| `POST /api/admin/notices` | Create a notice |
| `PUT /api/admin/notices/{id}` | Update a notice |
| `DELETE /api/admin/notices/{id}` | Delete a notice |
| `GET /api/admin/audit-log?target_type=&action=&limit=50&offset=0` | Admin audit log |

## Team issue editor

The `팀 이슈` screen lists, creates, edits, publishes, unpublishes, and deletes team issues in one place. Saving sends the whole form: category, title, summary, body, paired image URL/attribution, thought chips, the optional thought flow and authored briefing, and 1–8 distinct sources. New issues are created with `status: "draft"`, and publishing uses a separate route.

### Field limits

- Category: new issues can use only `사회`, `과학·기술`, and `교육`. Opening an issue in another category keeps that category.
- Title 1–160 characters, summary 1–1,000, body 1–32,000.
- Image URL and image attribution are set together or cleared together. The URL is an HTTP(S) address without credentials, up to 2,048 characters. Attribution is 1–240 characters.
- Thought chips split into `중요한 점` and `반대 측 우려`. Each list holds up to 8 items of 1–120 characters.
- Sources number 1–8 with unique URLs. Provider 1–80 characters, title 1–300, published time parseable by `Date.parse`, URL up to 2,048, attribution 1–240.
- The related video is optional: an HTTPS URL up to 2,048 characters. Its thumbnail must be an HTTPS address on `img1.daumcdn.net` or `t1.daumcdn.net`. Clearing the video URL and saving removes the video.

Only the admin screen can edit image attribution, and the public app does not show it.

### Authored thought flow

This optional field takes JSON in the API's `thought_flow` shape. `예시 불러오기 (AI 부정행위 이슈)` fills in the example JSON, and the client validates the shape before saving. When a flow is set, the app's `내 생각 정리` uses it instead of AI-generated steps. Leaving it empty keeps AI generation.

- The top-level keys are `question`, `issues`, `step2`, and `step3_clues`.
- `issues` holds exactly four choices of 1–32 characters each. The question is 1–120 characters and ends with `?`.
- `step2` has an entry for each choice and for `아직 잘 모르겠어요`, each with `question`, three `keywords`, three `clues`, and `next`.
- Each `next` entry, keyed by a keyword, a clue, or `아직 잘 모르겠어요`, has a `question` and three `keywords`.
- The app adds the `아직 잘 모르겠어요` and `직접 입력` chips, so the JSON must not include them.

### Authored briefing fields

This optional field takes JSON in the API's `authored_briefing` shape. The top-level keys are `question`, `impacts`, `facts`, `fact_titles`, and `related`; a field left as `null` comes from AI, and each `related` item is `{url, image_url, video_url}`.

`현재 브리핑 불러오기` fills the editor with the stored overrides plus any field from the cached AI briefing that passes the rules. The client mirrors the API's text and shape rules. The API also checks that each related URL is one of the issue's sources or a public article of the same category, and its `invalid_briefing` `detail` message is shown as the save error.

AI regeneration never overwrites saved fields. Saving a changed summary, body, or source list keeps the previous briefing visible until a new one is generated; editing only the title, image, thought chips, or flow does not trigger regeneration. Empty editor text sends `null` and clears the overrides.

## Overview metrics and CSV export

The `운영 지표` screen reads `GET /api/admin/overview`. It shows total participants and activity in the last ten minutes first. Each issue then expands into a briefing → 생각 정리 → comment → opinion map funnel, the top six step-1 choices, draft source/form, comment states (total, hidden, deleted, written from a draft, edited from a draft), and the latest opinion-map groups.

`의견 지도 다시 만들기` calls `POST /api/admin/issues/{id}/regenerate-map` to drop the cached map. The app rebuilds it from current comments on its next read.

CSV downloads use `GET /api/admin/export?table=...`. `prism-api` produces the file, and the session cookie authorizes the download. The tables are `participants`, `comments`, `thoughts`, `events`, and `users`.

## QR codes

The `QR 코드 생성` screen builds `https://wprism.bdev.io/?issue=<id>` in the browser. Open it from a crawled issue row with `QR 코드`, or enter an issue ID directly. Only safe integers of 1 or more are accepted.

The PNG downloads as `prism-issue-<id>-qr.png`, and the URL can be copied to the clipboard. QR generation uses the `qrcode` package, so no third-party QR service receives issue IDs.

## Local development

Requires Node.js compatible with Vite 8 and npm.

```sh
npm ci
cp .dev.vars.example .dev.vars
# Replace the three values in .dev.vars with local-only values.
npm run dev
```

`.dev.vars` is excluded from git and must never be committed. At runtime the same values come from Worker secrets.

| Name | Purpose |
| --- | --- |
| `ADMIN_PASSWORD` | Password entered on the admin login screen |
| `SESSION_SECRET` | HMAC key for session cookies. Use at least 32 random bytes |
| `ADMIN_TOKEN` | Server-to-server Bearer token expected by `prism-api` |

## Checks

```sh
npm run typecheck
npm test
npm run build
```

`npm test` runs `vitest run` over `test/**/*.test.ts` in the Node environment.

## Deployment

1. Create the private repository and push the local repository.

   ```sh
   gh repo create Norangtongdal/prism-admin --private
   ```

2. Set the three Worker secrets. `ADMIN_TOKEN` must match the `prism-api` Worker secret; set the `prism-api` copy through that repository's approved release process.

   ```sh
   npx wrangler secret put ADMIN_PASSWORD
   npx wrangler secret put SESSION_SECRET
   npx wrangler secret put ADMIN_TOKEN
   ```

3. Confirm the `prism-api` Worker is visible as a Service Binding in the same Cloudflare account and that the `aprism.bdev.io` custom domain is ready.

4. Deploy only after explicit approval for production. `wrangler.jsonc` has no `account_id`, so set the `CLOUDFLARE_ACCOUNT_ID` environment variable before deploying.

   ```sh
   npm run deploy
   ```

## License

The source code in this repository is licensed under the [Apache License 2.0](LICENSE). The copyright notice is `Copyright 2026 NorangTongDal`; the contributor list and attribution notice are in [NOTICE](NOTICE). CSS and design-token files count as source code.

The license covers source code only. Prism and NorangTongDal characters, logos and design assets are not covered, including assets added to this repository later or distributed by other Prism repositories. They are Copyright 2026 NorangTongDal, all rights reserved: not licensed under the Apache License 2.0, with no right to copy, modify or redistribute them.

Third-party software and content remain under their own licenses.

Section 6 of the Apache License 2.0 grants no rights to trade names, trademarks, service marks or product names. Having this repository does not give you the right to present "Prism" or "NorangTongDal" names or logos as your own.
