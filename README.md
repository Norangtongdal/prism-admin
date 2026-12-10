# Prism Admin

[English](README.en.md)

Prism의 비공개 관리자 화면이다. Cloudflare Worker `prism-admin`으로 `https://aprism.bdev.io`에 배포한다. Hono가 로그인과 세션, `/api/admin/*` 프록시를 맡고 React/Vite가 관리 화면을 그린다. 인증된 관리 API 요청은 Service Binding `PRISM_API`를 거쳐 `prism-api`로 전달된다.

## 구성

| 경로 | 역할 |
| --- | --- |
| `src/worker.ts` | Hono 앱. 로그인, 세션 확인, 관리 API 프록시, 보안 헤더 |
| `src/auth.ts` | HMAC-SHA256 세션 서명과 비밀번호 비교 |
| `src/client/` | React 화면, 관리 API 클라이언트, 입력 검증 |
| `test/` | Vitest 테스트 |
| `wrangler.jsonc` | Worker 이름, 커스텀 도메인, Service Binding, 빌드 산출물 설정 |

`wrangler.jsonc`는 SPA 폴백(`not_found_handling: "single-page-application"`)을 켜고 `/api/*`만 Worker로 먼저 보낸다. Worker는 `nodejs_compat` 플래그를 쓰며 호환 날짜는 2026-11-23이다. 관측성과 trace도 켜져 있다.

## 화면

사이드바에서 화면을 고른다. 로그인 직후 첫 화면은 대시보드다.

| 화면 | 하는 일 |
| --- | --- |
| 대시보드 | 오늘 가입자·댓글·신고 수, 미처리 신고, 수집/팀 이슈 상태, 이번 달 AI 비용, 마지막 크롤링·요약 실행 |
| 운영 지표 | 전체 참여자와 최근 10분 활동, 이슈별 단계 퍼널, 1단계 선택 분포, 초안 출처·양식, 댓글 상태, 최신 의견 지도, CSV 내보내기 |
| 신고 처리 | 미처리 신고만 보여 준다. 처리됨 또는 기각으로 닫으면 목록에서 빠진다 |
| 사용자 관리 | ID·닉네임·이메일로 50개씩 검색한다. 최근 댓글 최대 100개를 보여 주고, 정지 사유와 종료 시각을 받아 계정을 정지하거나 해제한다 |
| 수집 이슈 | 제목으로 검색한다. 숨김·해제, 홈 상단 고정·해제, 브리핑 재생성 예약, QR 코드 열기 |
| QR 코드 생성 | 이슈 ID로 웹 브리핑 QR 코드를 만든다 |
| 팀 이슈 | 팀 이슈 목록, 작성, 수정, 게시·내리기, 삭제 |
| 공지사항 | API 공지를 작성·수정·삭제하고 게시와 고정을 관리한다. 고정은 최대 3개다 |
| 관리 작업 기록 | 작업자 `ADMIN`으로 남은 감사 로그를 읽기 전용으로 본다 |
| 댓글 관리 | 최근/신고 댓글을 50개씩 넘기며 신고 사유·메모와 숨김 상태를 보여 준다. 숨김·해제·삭제는 확인 창을 거친다 |

## 인증과 세션

Worker는 `ADMIN_PASSWORD`, `SESSION_SECRET`, `ADMIN_TOKEN` 세 secret이 모두 있을 때만 로그인을 연다. 하나라도 빠지면 `POST /api/login`은 `503 login_disabled`로 끝난다. 비밀번호가 틀리면 `401 invalid_credentials`, 요청 본문이 JSON이 아니면 `400 invalid_input`이다.

세션 쿠키 이름은 `prism_admin_session`이다. base64url로 인코딩한 `{ "exp": ... }` 페이로드에 `SESSION_SECRET`으로 서명한 HMAC-SHA256 값을 붙인다. 쿠키는 12시간(`Max-Age=43200`) 유지되고 `Path=/`, `HttpOnly`, `Secure`, `SameSite=Strict`가 붙는다. `GET /api/session`은 `{ authenticated }`를 돌려주고, `POST /api/logout`은 쿠키를 즉시 만료시킨다.

비밀번호는 SHA-256 다이제스트를 상수 시간으로 비교한다.

## 관리 API 프록시

`/api/admin/*`는 세션 쿠키가 유효해야 통과한다. 없으면 `401 unauthorized`다. 통과한 요청은 접미사만 남겨 `PRISM_API` 바인딩의 `/admin/api/*`로 보낸다. 이때 브라우저의 `Cookie`와 `Authorization` 헤더를 지우고 `ADMIN_TOKEN`을 `Bearer`로 넣는다. 메서드, 쿼리, 본문, 응답 상태와 본문은 그대로 넘긴다. `ADMIN_TOKEN`이 없으면 `503 admin_proxy_unavailable`이다.

`/api/*`의 `POST`, `PUT`, `PATCH`, `DELETE`는 `Content-Type: application/json`을 요구한다. 아니면 `415 json_required`다. 본문이 필요 없는 숨김·삭제·게시 요청도 화면이 `{}`를 보내는 이유가 여기에 있다. API는 그 본문을 읽지 않는다.

API 응답에는 `Cache-Control: no-store`가 붙는다. 모든 응답에는 CSP와 `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`를 설정한다. Worker가 만드는 응답은 `src/worker.ts`가, 빌드 산출물은 `public/_headers`가 같은 헤더를 맡는다. Worker가 처리하지 못한 경로는 `404 not_found` JSON으로 끝난다.

## API 경로

브라우저는 `/api/admin/*`를 호출한다. 프록시를 지나면 같은 접미사가 `prism-api`의 `/admin/api/*`로 바뀐다.

| 경로 | 용도 |
| --- | --- |
| `GET /api/session` | 세션 상태 확인 |
| `POST /api/login` | 관리자 로그인 |
| `POST /api/logout` | 로그아웃 |
| `GET /api/admin/dashboard` | 대시보드 지표 |
| `GET /api/admin/overview` | 운영 지표 |
| `POST /api/admin/issues/{id}/regenerate-map` | 의견 지도 캐시 삭제 |
| `GET /api/admin/export?table=participants` | 참여자 CSV. `comments`, `thoughts`, `events`, `users`도 같은 형식 |
| `GET /api/admin/comments?status=recent&limit=50&offset=0` | 댓글 목록. `status=reported`는 신고 댓글 |
| `POST /api/admin/comments/{id}/hide` | 댓글 숨김 |
| `POST /api/admin/comments/{id}/unhide` | 댓글 숨김 해제 |
| `DELETE /api/admin/comments/{id}` | 댓글 삭제 |
| `GET /api/admin/reports?limit=50&offset=0` | 미처리 신고 목록 |
| `POST /api/admin/reports/{id}/resolve` | 신고 처리(`processed`) 또는 기각(`rejected`) |
| `GET /api/admin/users?q=&limit=50&offset=0` | 사용자 검색 |
| `GET /api/admin/users/{id}` | 사용자 상세와 최근 댓글 |
| `POST /api/admin/users/{id}/suspend` | 계정 정지 |
| `POST /api/admin/users/{id}/unsuspend` | 정지 해제 |
| `GET /api/admin/crawled-issues?q=&limit=50&offset=0` | 수집 이슈 목록 |
| `POST /api/admin/crawled-issues/{id}/hide` | 수집 이슈 숨김. `unhide`, `pin`, `unpin`, `regenerate-briefing`도 같은 형식 |
| `GET /api/admin/issues` | 팀 이슈 목록 |
| `POST /api/admin/issues` | 팀 이슈 등록(초안) |
| `GET /api/admin/issues/{id}` | 팀 이슈 조회 |
| `PUT /api/admin/issues/{id}` | 팀 이슈 전체 교체 |
| `DELETE /api/admin/issues/{id}` | 팀 이슈와 연결된 출처 삭제 |
| `POST /api/admin/issues/{id}/publish` | 팀 이슈 게시. `unpublish`는 게시 내리기 |
| `GET /api/admin/notices` | 공지 목록 |
| `POST /api/admin/notices` | 공지 등록 |
| `PUT /api/admin/notices/{id}` | 공지 수정 |
| `DELETE /api/admin/notices/{id}` | 공지 삭제 |
| `GET /api/admin/audit-log?target_type=&action=&limit=50&offset=0` | 관리 작업 기록 |

## 팀 이슈 편집기

`팀 이슈` 화면은 목록, 작성, 수정, 게시·내리기, 삭제를 한자리에서 처리한다. 저장할 때는 폼 전체를 보낸다. 카테고리, 제목, 요약, 본문, 이미지 URL과 출처 표기, 생각할 점, 선택 항목인 생각 정리 흐름과 브리핑, 출처 1~8개가 함께 간다. 새 이슈는 `status: "draft"`로 만들고, 게시는 `publish` 경로로 따로 한다.

### 입력 제한

- 카테고리: 새 이슈는 `사회`, `과학·기술`, `교육`만 고를 수 있다. 다른 카테고리 이슈를 열면 기존 카테고리를 유지한다.
- 제목 1~160자, 요약 1~1,000자, 본문 1~32,000자.
- 이미지 URL과 출처 표기는 둘 다 넣거나 둘 다 비운다. URL은 자격 증명이 없는 HTTP(S) 주소, 최대 2,048자다. 출처 표기는 1~240자.
- 생각할 점은 `중요한 점`과 `반대 측 우려`로 나뉜다. 각각 최대 8개, 항목당 1~120자다.
- 출처는 1~8개다. URL이 겹치면 안 된다. 제공자 1~80자, 제목 1~300자, 발행 시각은 `Date.parse`가 읽을 수 있는 값, URL 최대 2,048자, 출처 표기 1~240자다.
- 관련 영상은 선택이다. HTTPS URL, 최대 2,048자. 썸네일은 `img1.daumcdn.net` 또는 `t1.daumcdn.net`의 HTTPS 주소만 쓴다. 영상 URL을 비우고 저장하면 영상이 빠진다.

이미지 출처 표기는 관리자 화면에서만 고칠 수 있고 공개 앱에는 나오지 않는다.

### 생각 정리 질문 흐름

선택 항목이다. API의 `thought_flow` 모양 그대로 JSON을 넣는다. `예시 불러오기 (AI 부정행위 이슈)`가 예시 JSON을 채우고, 저장 전에 클라이언트가 형식을 검사한다. 값이 있으면 앱의 `내 생각 정리`가 AI 대신 이 흐름을 쓴다. 비워 두면 AI가 질문을 만든다.

- 최상위 키는 `question`, `issues`, `step2`, `step3_clues` 네 개다.
- `issues`는 정확히 4개, 각 1~32자다. 질문은 1~120자이고 `?`로 끝난다.
- `step2`는 선택지마다, 그리고 `아직 잘 모르겠어요`마다 `question`, `keywords` 3개, `clues` 3개, `next`를 둔다.
- `next`는 키워드·단서·`아직 모르겠어요`마다 `question`과 `keywords` 3개를 둔다.
- `아직 잘 모르겠어요`와 `직접 입력` 칩은 앱이 붙이므로 JSON에 넣지 않는다.

### 브리핑 직접 편집

선택 항목이다. API의 `authored_briefing` 모양 그대로 JSON을 넣는다. 최상위 키는 `question`, `impacts`, `facts`, `fact_titles`, `related` 다섯 개이고, `null`로 둔 항목은 AI가 채운다. `related`의 각 항목은 `{url, image_url, video_url}`이다.

`현재 브리핑 불러오기`는 저장된 직접 입력 값에, 캐시된 AI 브리핑에서 규칙을 통과한 항목을 더해 채운다. 클라이언트는 문장 규칙과 모양 규칙을 API와 같게 검사한다. API는 `related`의 url이 이 이슈의 출처이거나 같은 분야의 공개 기사인지도 보고, `invalid_briefing`의 `detail` 메시지를 저장 오류로 보여 준다.

AI가 브리핑을 다시 만들어도 직접 입력한 항목은 바뀌지 않는다. 요약·본문·출처를 바꿔 저장하면 새 브리핑이 나올 때까지 이전 브리핑이 보인다. 제목, 이미지, 생각할 점, 흐름만 고치면 재생성되지 않는다. 편집기를 비우고 저장하면 `null`을 보내 직접 입력 값을 지운다.

## 운영 지표와 CSV 내보내기

`운영 지표` 화면은 `GET /api/admin/overview`를 읽는다. 전체 참여자와 최근 10분 활동을 먼저 보여 주고, 이슈마다 브리핑 → 생각 정리 → 댓글 → 의견 지도 퍼널, 1단계 선택 상위 6개, 초안 출처·양식, 댓글 상태(전체·숨김·삭제·초안에서 씀·초안 고쳐 씀), 최신 의견 지도 묶음을 펼친다.

`의견 지도 다시 만들기`는 `POST /api/admin/issues/{id}/regenerate-map`을 호출해 캐시된 지도를 버린다. 앱이 다음에 읽을 때 현재 댓글로 지도를 다시 만든다.

CSV는 `GET /api/admin/export?table=...`로 내려받는다. 파일은 `prism-api`가 만들고 세션 쿠키가 다운로드 요청을 인증한다. 표는 `participants`(참여자), `comments`(댓글), `thoughts`(생각 기록), `events`(행동 이벤트), `users`(계정)다.

## QR 코드

`QR 코드 생성` 화면은 `https://wprism.bdev.io/?issue=<id>` 주소를 브라우저 안에서 만든다. 수집 이슈 행의 `QR 코드` 버튼으로 열거나, 이슈 ID를 직접 넣어 쓸 수 있다. ID는 1 이상의 안전한 정수만 받는다.

PNG는 `prism-issue-<id>-qr.png` 이름으로 내려받고 URL은 클립보드로 복사할 수 있다. QR은 `qrcode` 패키지로 만들며, 이슈 ID가 외부 QR 서비스로 가지 않는다.

## 로컬 개발

Vite 8과 npm이 동작하는 Node.js가 필요하다.

```sh
npm ci
cp .dev.vars.example .dev.vars
# .dev.vars의 세 값을 로컬 전용 값으로 바꾼다.
npm run dev
```

`.dev.vars`는 git에서 제외된다. 커밋하지 않는다. 런타임에는 같은 값이 Worker secret에서 온다.

| 이름 | 쓰임 |
| --- | --- |
| `ADMIN_PASSWORD` | 로그인 화면에서 입력하는 관리자 비밀번호 |
| `SESSION_SECRET` | 세션 쿠키 서명용 HMAC 키. 32바이트 이상 무작위 값을 권장 |
| `ADMIN_TOKEN` | `prism-api`가 기대하는 서버 간 Bearer 토큰 |

## 검사

```sh
npm run typecheck
npm test
npm run build
```

`npm test`는 `vitest run`이고 `test/**/*.test.ts`를 Node 환경에서 실행한다.

## 배포

1. 비공개 저장소를 만들고 로컬 저장소를 올린다.

   ```sh
   gh repo create Norangtongdal/prism-admin --private
   ```

2. Worker secret 세 개를 설정한다. `ADMIN_TOKEN`은 `prism-api`의 Worker secret과 같은 값이어야 한다. `prism-api` 쪽 값은 그 저장소의 승인된 배포 절차로 설정한다.

   ```sh
   npx wrangler secret put ADMIN_PASSWORD
   npx wrangler secret put SESSION_SECRET
   npx wrangler secret put ADMIN_TOKEN
   ```

3. 같은 Cloudflare 계정에 `prism-api` Worker가 Service Binding으로 보이는지, `aprism.bdev.io` 커스텀 도메인이 준비됐는지 확인한다.

4. 프로덕션 배포를 명시적으로 승인받은 뒤에만 배포한다. `wrangler.jsonc`에 `account_id`를 두지 않으므로 배포 전에 `CLOUDFLARE_ACCOUNT_ID` 환경 변수를 설정한다.

   ```sh
   npm run deploy
   ```

## 라이선스

이 저장소의 소스 코드는 [Apache License 2.0](LICENSE)으로 배포한다. 저작권 표기는 `Copyright 2026 NorangTongDal`이고, 기여자 목록과 고지는 [NOTICE](NOTICE)에 있다. CSS와 디자인 토큰 파일은 소스 코드로 본다.

라이선스는 소스 코드에만 적용된다. Prism과 NorangTongDal의 캐릭터, 로고, 디자인 에셋은 이 라이선스에 들어가지 않는다. 이 저장소에 나중에 더하는 에셋과 다른 Prism 저장소가 배포하는 에셋도 마찬가지다. 이 에셋은 `Copyright 2026 NorangTongDal`이고 모든 권리를 보유한다. Apache License 2.0으로 배포하는 것이 아니며, 복제·수정·재배포할 권리를 주지 않는다.

제3자 소프트웨어와 콘텐츠는 각 권리자의 라이선스를 따른다.

Apache License 2.0 6조는 상표권을 주지 않는다. 이 저장소를 받았다고 해서 "Prism"이나 "NorangTongDal" 상호·로고를 자기 것으로 표시할 권리가 생기지는 않는다.
