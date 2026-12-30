# contribfolio

공개 GitHub 데이터를 활용하는 오픈소스 기여 포트폴리오 서비스입니다.

GitHub 사용자명으로 공개 프로필과 외부 프로젝트별 PR·Merged PR·Issue 횟수, 원문으로 연결되는 상세 기여 이력을 확인할 수 있습니다. PR과 관련 Issue를 저장소별로 묶은 카드를 Markdown 한 줄로 README에 넣을 수 있습니다.

GitHub로 로그인하면 자신의 대시보드에서 Pull Shark 배지의 다음 등급까지 진행률을 볼 수 있습니다. 허용한 비공개 저장소의 PR도 합산합니다. 다른 기능은 로그인 없이 이용할 수 있습니다.

## 기술 스택

Next.js App Router, TypeScript, Tailwind CSS, shadcn/ui, Recharts, Octokit, oauth4webapi, iron-session, Cheerio, Vercel.

## 로컬 실행

Node.js 24와 npm을 기준으로 하며 Node.js 26도 지원합니다.
개발 서버와 프로덕션 빌드는 Webpack을 사용합니다.

```bash
git clone https://github.com/kiimyjun/contribfolio.git
cd contribfolio
npm ci
```

`.env.local`이 없으면 예시 파일을 복사합니다.

```bash
cp .env.example .env.local
npm run dev
```

[http://localhost:3000](http://localhost:3000)에서 화면을 확인합니다.

## 환경변수

| 변수                       | 용도                                                   | 필수 여부      |
| -------------------------- | ------------------------------------------------------ | -------------- |
| `GITHUB_TOKEN`             | 서버의 공개 GitHub API 요청 인증                       | 선택           |
| `NEXT_PUBLIC_SITE_URL`     | README 카드 이미지의 공개 HTTPS 루트 주소              | 선택           |
| `GITHUB_APP_CLIENT_ID`     | GitHub App의 Client ID                                 | 로그인 사용 시 |
| `GITHUB_APP_CLIENT_SECRET` | GitHub App의 Client secret                             | 로그인 사용 시 |
| `GITHUB_APP_SLUG`          | GitHub App 주소 `github.com/apps/{slug}`의 마지막 부분 | 로그인 사용 시 |
| `SESSION_SECRET`           | 세션 쿠키를 암호화하는 32자 이상의 임의 문자열         | 로그인 사용 시 |

로그인용 변수 네 개가 모두 있어야 로그인 버튼이 표시됩니다. 하나라도 없으면 로그인과 배지 진행률만 꺼지고 공개 기능은 그대로 동작합니다. 발급 방법은 [GitHub 로그인 설정](#github-로그인-설정)을 참고합니다.

토큰 없이 공개 REST API를 호출하면 낮은 호출 한도가 적용됩니다. 토큰에는 공개 데이터 조회에 필요한 최소 권한을 부여하고, `.env.local` 또는 배포 환경변수에만 저장합니다. `NEXT_PUBLIC_` 접두어를 붙이지 않습니다. `.env.example`에는 실제 값을 넣지 않습니다.

## 주요 명령

| 명령                   | 기능                                     |
| ---------------------- | ---------------------------------------- |
| `npm run dev`          | 개발 서버 실행                           |
| `npm run lint`         | ESLint 검사                              |
| `npm test`             | 입력 검증, 프로필 및 기여 API 동작 검사  |
| `npm run typecheck`    | TypeScript 검사                          |
| `npm run build`        | 프로덕션 빌드                            |
| `npm start`            | 프로덕션 서버 실행                       |
| `npm run check`        | ESLint, 테스트, 타입 검사, 프로덕션 빌드 |
| `npm run format:check` | 코드 포맷 검사                           |

## 구조

| 경로                       | 역할                                    |
| -------------------------- | --------------------------------------- |
| `src/app`                  | App Router 페이지와 API                 |
| `src/components/ui`        | 기본 UI 컴포넌트                        |
| `src/lib/server`           | 서버 전용 환경변수 및 GitHub 클라이언트 |
| `src/lib/server/auth`      | GitHub 로그인과 세션                    |
| `src/lib/achievements`     | 배지 등급 기준과 진행률 계산            |
| `.github/workflows/ci.yml` | PR 및 main 검사                         |

## 공개 프로필 API

`GET /api/github/users/{username}`으로 개인 계정의 공개 프로필을 조회합니다. 사용자명은 대소문자를 구분하지 않으며, 앞뒤 공백과 맨 앞의 `@`는 정리합니다.

```bash
curl http://localhost:3000/api/github/users/kiimyjun
```

성공 응답은 `{ "profile": { ... } }`, 오류 응답은 `{ "error": { "code": "...", "message": "..." } }` 형태입니다.

| 상태 코드 | 의미                                                    |
| --------- | ------------------------------------------------------- |
| `200`     | 공개 프로필 조회 성공                                   |
| `400`     | 사용자명 형식 오류                                      |
| `404`     | 공개 프로필을 찾을 수 없음                              |
| `422`     | 조직 계정 등 지원하지 않는 계정 유형                    |
| `429`     | GitHub 호출 제한, `Retry-After` 헤더로 재시도 시간 안내 |
| `502`     | GitHub 연결 실패 또는 응답 오류                         |
| `503`     | 서버 인증 또는 접근 권한 문제                           |
| `500`     | 예상하지 못한 서버 오류                                 |

성공한 조회는 서버에서 사용자명별로 캐싱하고 300초 후 재검증합니다. 재검증 중에는 이전 결과가 반환될 수 있어 응답의 `fetchedAt`과 화면에 조회 시각을 표시합니다. 오류 응답은 브라우저에 캐싱하지 않습니다. 이메일과 비공개 저장소 정보, 인증 여부에 따라 달라질 수 있는 팔로워·팔로잉 수는 응답에 포함하지 않습니다.

## 공개 기여 API

`GET /api/github/users/{username}/contributions`으로 개인 계정이 외부 공개 저장소에 작성한 PR과 Issue를 조회합니다. 본인이 소유한 저장소를 제외하며, 소속 조직의 저장소는 포함될 수 있습니다. 공개 저장소의 오픈소스 라이선스는 검증하지 않습니다. Review는 아직 제공하지 않습니다.

```bash
curl 'http://localhost:3000/api/github/users/kiimyjun/contributions?page=1&kind=merged&repository=owner/repo'
```

| 쿼리         | 기본값      | 허용 값                                   |
| ------------ | ----------- | ----------------------------------------- |
| `page`       | `1`         | 필터 결과 내의 페이지 번호, 페이지당 20건 |
| `kind`       | `all`       | `all`, `pr`, `merged`, `issue`            |
| `repository` | 전체 저장소 | `owner/repo`, 대소문자 구분 없음          |

성공 응답은 `{ "contributions": { ... } }` 형태로 `summary`, `projects`, `coverage`, `unknownMergedCount`, `items`, `filters`, `pagination`을 포함합니다. 집계와 프로젝트 목록은 전체 수집 범위 기준이며, 필터와 페이지는 상세 이력에만 적용됩니다. 알 수 없는 쿼리, 중복된 쿼리, 잘못된 값과 결과 범위를 벗어난 페이지는 `400 INVALID_QUERY`를 반환합니다. 그 외 상태 코드는 프로필 API와 같습니다.

GitHub 검색 API의 `is:public`, `author`, `-user` 조건으로 PR과 Issue를 각각 최신 200건까지 수집합니다. 유형별 조회에 최대 두 번의 검색 요청을 사용하며, 성공한 결과는 사용자명·유형별로 300초 캐싱합니다. 캐시 재검증 중에는 이전 결과가 반환될 수 있습니다. 상세 이력 페이지는 같은 캐시를 사용해 추가 검색 요청을 줄입니다.

`coverage`는 유형별 검색 결과 수, 수집 수, 수집 한도, 조회 시각과 `complete`·`partial`·`unavailable` 상태를 제공합니다. 검색 결과가 한도를 넘거나 불완전한 경우, 중복·검증 실패로 제외한 항목이 있으면 `partial`로 표시합니다. 검색 색인이나 삭제된 이력의 누락 가능성 때문에 생애 전체 기여 횟수를 보장하지 않습니다.

한 유형의 조회가 실패하면 다른 유형은 유지하고, 실패한 유형의 횟수는 `null`로 반환합니다. 두 유형 모두 실패하면 오류 응답을 반환합니다. `Merged PR`은 PR에 포함되는 부분집합입니다. 닫힌 PR도 병합 시각이 없으면 병합된 것으로 간주하지 않으며, 병합 메타데이터 자체를 확인할 수 없는 경우 관련 병합 합계는 `null`입니다. 화면에서는 확인할 수 없는 횟수를 `—`로 표시합니다.

## README 포트폴리오

사용자를 검색하면 `/?user={username}` 대시보드가 열립니다. 왼쪽에는 프로필·기여 요약·프로젝트 목록이 고정되고, 오른쪽 **기여 활동** 탭에서 월별 이력을 필터링합니다. **README 만들기** 탭에서는 카드를 만듭니다.

README 카드는 Shields.io 배지처럼 서버가 요청을 받을 때마다 SVG로 그려 반환합니다. YAML 파일, GitHub Actions 설정, 이미지 커밋, 로그인, 개인 토큰이 필요하지 않습니다.

1. GitHub 사용자명을 검색하고 **README 만들기** 탭을 엽니다.
2. 표시할 PR을 선택합니다. 미리 선택되는 항목은 없습니다.
3. 제목·설명·순서를 다듬고, 필요하면 같은 저장소의 관련 Issue를 추가합니다.
4. 라이트·다크 미리보기에서 삽입 방식을 고릅니다.
5. **Markdown 복사**를 누르고 `README.md`에 붙여 넣습니다. 코드 블록으로 감싸지 않습니다.

대표 PR과 관련 Issue를 각각 최대 6개까지 선택합니다. 관련 Issue는 직접 선택한 항목이며 자동으로 PR 연결 관계를 판정하지 않습니다. 다른 사람이 작성한 공개 Issue도 같은 저장소라면 URL로 추가할 수 있습니다. 마지막 PR을 해제하면 해당 저장소의 Issue 선택도 해제됩니다.

### 삽입 방식

**전체 이미지 한 장**은 Markdown 한 줄로 모든 기여를 표시합니다.

```md
![Contributions](https://contribfolio.vercel.app/api/github/users/{username}/card?part=overview&config={config})
```

**저장소별 카드**는 저장소마다 한 줄이며, 카드를 누르면 해당 저장소에서 내가 작성한 PR 목록으로 이동합니다. 필요한 줄만 골라 넣을 수 있습니다. 포트폴리오 제목은 전체 이미지에만 표시됩니다.

```md
[![lighteval](https://contribfolio.vercel.app/api/github/users/{username}/card?part=grouped&repository={owner}/{repo}&config={config})](https://github.com/{owner}/{repo}/pulls?q=is%3Apr%20author%3A{username})
```

카드에는 저장소 이름과 PR·병합·Issue 수, 항목별 상태 아이콘·제목·번호·상태 배지가 표시됩니다. 한 줄을 넘는 제목과 설명은 말줄임표로 줄입니다. 카드는 GitHub Primer 색상을 사용하고, SVG 안의 `prefers-color-scheme`으로 라이트·다크 테마에 맞춰 색이 바뀝니다. 병합된 PR은 GitHub 공식 Octicons의 보라색 `git-merge` 아이콘, 열린 PR·Issue는 초록색, 닫힌 항목은 회색으로 표시합니다. 아이콘 라이선스는 `THIRD_PARTY_NOTICES.md`에 포함합니다.

### 갱신과 캐시

PR 병합과 Issue 상태는 README를 수정하지 않아도 반영됩니다. GitHub 조회 결과와 카드 이미지를 각각 300초 캐싱하고 GitHub 이미지 프록시도 이미지를 캐싱하므로, 실제 반영까지 몇 분 이상 걸릴 수 있습니다. 캐시가 만료된 뒤 첫 조회는 이전 상태를 반환하고 다음 조회부터 새 상태를 반환할 수 있습니다. 직접 바꾸지 않은 제목은 GitHub의 현재 제목을 따릅니다.

표시할 기여나 제목·설명·순서를 바꾸면 Markdown을 다시 복사해 교체합니다.

### 설정과 주소 길이

선택 항목과 직접 바꾼 내용은 URL의 `config`에 base64url로 들어 있습니다. 별도 데이터베이스에 저장하지 않으며, 암호화가 아니므로 누구나 내용을 읽을 수 있습니다. 토큰은 포함하지 않습니다. 주소를 줄이기 위해 저장소 이름은 한 번만 넣고, GitHub 원래 제목과 기본값은 생략합니다.

GitHub 이미지 프록시는 너무 긴 주소를 `414`로 거부합니다. 이미지 주소가 3,900자를 넘으면 Markdown 대신 줄이는 방법을 안내합니다.

### 표시되지 않는 기여

서버는 요청마다 저장소 공개 여부와 PR 작성자를 확인합니다. 삭제되거나 비공개가 된 항목은 카드에서 제외하고 나머지를 표시하며, 남은 PR이 없으면 `404`를 반환합니다. GitHub 조회 한도나 장애로 확인하지 못하면 불완전한 카드 대신 캐싱하지 않는 오류를 반환합니다.

### 이전 방식과의 호환

- **GitHub Actions 카드**: 이미 설치한 워크플로와 저장소에 커밋된 이미지는 그대로 동작합니다. `action.yml`과 기존 설정 형식을 계속 지원합니다. 새 방식으로 옮기려면 README의 카드 코드를 새 Markdown으로 바꾼 뒤 `.github/workflows/contribfolio.yml`과 `profile-contribfolio/`를 삭제합니다.
- **기존 서버 카드 URL**: `part=repository`, `part=entry`와 이전 `config` 형식을 계속 지원합니다.

### 포트폴리오 API

- `GET /api/github/users/{username}/portfolio`: `{ "portfolio": { "username": "...", "prs": { "items": [], "coverage": {} }, "issues": { "items": [], "coverage": {} } }, "siteUrl": "https://public-service.example", "actionRef": "commit-sha" }` 형태로 선택 자료와 공개 카드 주소를 반환합니다. 공개 주소를 결정하지 못한 로컬 환경에서는 `siteUrl`이 `null`입니다. 기존 유형별 캐시를 재사용하며 쿼리는 지원하지 않습니다. PR 조회 실패는 오류 응답, Issue 조회 실패는 `unavailable`로 표시합니다.
- `GET /api/github/users/{username}/portfolio/issue?repository=owner/repo&number=123`: 공개 저장소 여부를 먼저 확인한 후 Issue의 공개 필드만 반환합니다. PR 번호를 Issue로 추가하거나 비공개·내부 저장소를 조회할 수 없습니다. 확인할 수 없으면 `404 ISSUE_NOT_FOUND`를 반환합니다.
- `GET /api/github/users/{username}/card?part=overview&config=...`: 선택한 전체 기여를 SVG 한 장으로 반환합니다.
- `GET /api/github/users/{username}/card?part=grouped&repository=owner/repo&config=...`: 저장소 하나의 PR과 Issue를 SVG 한 장으로 반환합니다.
- `GET /api/github/users/{username}/card?part=repository&repository=owner/repo&config=...`: 저장소 헤더 SVG를 반환합니다. 이전 README 호환용입니다.
- `GET /api/github/users/{username}/card?part=entry&entry=...&config=...`: 개별 PR·Issue SVG를 반환합니다. 이전 README 호환용입니다.

카드 API는 설정·대상·공개 소스·작성자를 검증하며, 잘못된 요청은 `400 INVALID_QUERY`, 확인할 수 없는 PR은 `404 CONTRIBUTION_NOT_FOUND`를 반환합니다. 사용자 토큰은 공유 코드에 포함하지 않습니다.

`/api/health`에서는 앱 상태를 확인할 수 있습니다.

## Achievement Progress

로그인한 계정의 GitHub 사용자 ID와 검색한 프로필의 ID가 같을 때만 대시보드에 진행률을 표시합니다. 다른 사람을 검색하면 요청도 보내지 않습니다. README 카드, SVG, 공개 API에는 이 값이 포함되지 않습니다.

| 등급   | Pull Shark (병합된 PR) | Pair Extraordinaire (공동 작성한 병합 PR) |
| ------ | ---------------------- | ----------------------------------------- |
| Locked | 0~1                    | 0                                         |
| Base   | 2                      | 1                                         |
| Bronze | 16                     | 10                                        |
| Silver | 128                    | 24                                        |
| Gold   | 1024                   | 48                                        |

GitHub은 배지 기준을 공개하지 않습니다. 위 표는 널리 알려진 값입니다.

### 실제 등급과 추정 진행률

등급은 GitHub 공개 프로필에서 확인하고, 진행률은 API로 센 개수로 추정합니다. 둘은 응답에서도 따로 있습니다.

| 필드                  | 내용                                                          |
| --------------------- | ------------------------------------------------------------- |
| `badge`               | 공개 프로필에 보이는 실제 등급                                |
| `progress`, `sources` | API로 센 개수와 그 개수만으로 계산한 진행률                   |
| `estimate`            | 화면에 표시하는 값. 실제 등급의 기준과 API 개수 중 큰 값 사용 |

- API 개수가 실제 등급의 기준보다 적으면 기준값으로 올립니다. 두 값을 더하지 않습니다. 예를 들어 Pair Extraordinaire `Base`인데 API 개수가 0이면 `최소 1개`, `최소 10%`, `최대 9개 남음`으로 표시합니다.
- 조회하지 못한 PR이 있을 수 있을 때도 `최소`와 `최대`를 붙입니다.
- API 개수가 다음 등급의 기준을 넘어도 등급은 GitHub 배지를 따릅니다. GitHub에서 비공개 기여를 배지 집계에서 뺐다면 이런 차이가 생길 수 있습니다.
- API로 하나도 세지 못해도 배지를 확인했으면 실제 등급과 기준값을 표시합니다. 둘 다 실패하면 오류를 반환합니다.
- 배지가 보이지 않으면 `not_shown`, 프로필을 읽지 못하면 `unavailable`입니다. 숨긴 배지나 비공개 프로필일 수 있으므로 미획득으로 표시하지 않습니다.

배지를 조회하는 공식 API는 REST와 GraphQL 모두 없습니다. 그래서 GitHub의 `robots.txt`가 허용하는 `https://github.com/{username}?tab=achievements&achievement={id}` 페이지를 로그인한 본인 것만, 진행률을 조회할 때 한 번 읽습니다. 이 요청에는 토큰이나 쿠키를 보내지 않으며 결과를 저장하지 않습니다. GitHub이 페이지 구조를 바꾸면 `unavailable`이 되고 API 개수는 그대로 표시합니다.

### 집계 범위

저장소 이름, PR 제목·본문, 커밋 메시지는 저장하거나 응답에 넣지 않습니다. Pull Shark는 GitHub 검색 결과의 전체 개수만 사용합니다. 본인 소유 저장소를 포함합니다. 다음 비공개 PR은 집계할 수 없습니다.

- GitHub App을 설치하지 않은 계정이나 조직의 저장소
- 설치할 때 선택하지 않은 저장소
- SAML SSO 인증이 필요한 조직 중 아직 인증하지 않은 곳

### Pair Extraordinaire 집계 방법

GitHub에는 공동 작성 PR의 개수를 알려주는 API가 없습니다. 후보 PR을 찾은 뒤 PR에 들어 있는 커밋을 직접 확인합니다.

1. 본인이 연 병합 PR과, 본인이 공동 작성자로 적힌 커밋이 포함된 다른 사람의 병합 PR을 찾습니다.
2. 커밋 하나에 본인과 다른 사람이 함께 작성자로 있는 PR만 셉니다. 여러 사람이 커밋을 따로 작성한 PR은 세지 않습니다.
3. PR의 고유 ID로 중복을 제거합니다.

공개 저장소는 GraphQL `Commit.authors`로, 비공개 저장소는 `Pull requests: Read-only` 권한으로 읽을 수 있는 REST API로 확인합니다. 추가 권한은 필요하지 않습니다.

결과는 확인된 최소 개수입니다. 다음은 집계되지 않습니다.

- 공개와 비공개 각각 최근 200개를 넘는 본인 PR, 다른 사람의 PR을 찾는 데 쓰는 커밋 50개를 넘는 부분, PR 하나에서 커밋 100개를 넘는 부분
- 다른 사람의 PR 중 기본 브랜치에 공동 작성 커밋이 남지 않은 것, 또는 공개 프로필 이메일이나 GitHub `noreply` 주소가 아닌 주소로 적힌 것
- 스쿼시 병합할 때만 추가된 공동 작성자

AI 도구와 봇도 공동 작성자로 셉니다. 2026년 12월에 공개 프로필의 획득 기록 65건을 확인했을 때 42건이 `@claude` 한 명과 작성한 PR이었습니다.

새 배지는 `src/lib/achievements/definitions.ts`에 등급을, `src/lib/server/github/achievement-service.ts`의 `counters`에 집계 방법을 추가합니다.

### 개인 진행률 API

`GET /api/me/achievements`는 세션의 계정만 조회하며 사용자명이나 ID를 받지 않습니다. `achievement`에 `pull-shark`(기본값) 또는 `pair-extraordinaire`를 넣어 배지 하나를 고릅니다. 모든 응답은 `Cache-Control: private, no-store`입니다.

| 상태 코드    | 의미                                                                                            |
| ------------ | ----------------------------------------------------------------------------------------------- |
| `200`        | 조회 성공. 일부만 조회했으면 `partial`이 `true`이고, 읽지 못한 쪽은 `unavailable`과 이유를 반환 |
| `400`        | 지원하지 않는 배지                                                                              |
| `401`        | 로그인하지 않음, 토큰 만료 또는 권한 철회                                                       |
| `429`        | 계정당 분당 Pull Shark 6회, Pair Extraordinaire 2회 또는 GitHub 한도 초과. `Retry-After` 포함   |
| `502`, `503` | GitHub 조회 실패                                                                                |

### 로그인과 세션

- GitHub App의 사용자 인증(OAuth)에 `state`와 PKCE(S256)를 적용합니다.
- 액세스 토큰은 암호화한 `HttpOnly`, `Secure`, `SameSite=Lax` 쿠키에만 있습니다. 데이터베이스나 브라우저 저장소에 저장하지 않습니다.
- 세션은 최대 8시간이며 갱신 토큰은 보관하지 않습니다. 만료되면 다시 로그인합니다.
- 로그아웃하면 쿠키를 지우고 GitHub에서도 토큰을 폐기합니다.
- 사용자 토큰과 `GITHUB_TOKEN`은 서로 다른 클라이언트에서만 사용합니다.

추가 인프라와 비용은 없습니다. 요청 제한은 서버 인스턴스별 메모리에서 처리하고, GitHub의 사용자별 한도가 함께 적용됩니다.

## GitHub 로그인 설정

### 1. GitHub App 등록

[새 GitHub App](https://github.com/settings/apps/new)에서 다음과 같이 입력합니다.

| 항목                                                   | 값                                                  |
| ------------------------------------------------------ | --------------------------------------------------- |
| GitHub App name                                        | 원하는 이름                                         |
| Homepage URL                                           | `https://contribfolio.vercel.app`                   |
| Callback URL                                           | `https://contribfolio.vercel.app/api/auth/callback` |
| Callback URL 추가                                      | `http://localhost:3000/api/auth/callback`           |
| Callback URL의 wildcard matching                       | 끔                                                  |
| Expire user authorization tokens                       | 켬                                                  |
| Request user authorization (OAuth) during installation | 끔                                                  |
| Setup URL                                              | `https://contribfolio.vercel.app/api/auth/setup`    |
| Redirect on update                                     | 켬                                                  |
| Webhook의 Active                                       | 끔                                                  |
| Where can this GitHub App be installed?                | Any account                                         |

`Request user authorization (OAuth) during installation`을 켜면 앱을 설치할 때 이 사이트에서 시작하지 않은 로그인이 Callback URL로 들어와 거부됩니다.

권한은 다음 두 가지만 사용합니다.

| 구분                   | 권한          | 수준                  |
| ---------------------- | ------------- | --------------------- |
| Repository permissions | Pull requests | Read-only             |
| Repository permissions | Metadata      | Read-only (자동 선택) |

Contents, 쓰기 권한, Organization permissions, Account permissions는 모두 `No access`로 둡니다.

### 2. 환경변수 발급

- `GITHUB_APP_CLIENT_ID`: App 설정 화면의 **Client ID**입니다. App ID가 아닙니다.
- `GITHUB_APP_CLIENT_SECRET`: 같은 화면의 **Client secrets**에서 새로 발급합니다.
- `GITHUB_APP_SLUG`: 공개 주소가 `https://github.com/apps/my-app`이면 `my-app`입니다.
- `SESSION_SECRET`: 아래 명령으로 만듭니다. 바꾸면 모든 사용자가 로그아웃됩니다.

```bash
openssl rand -base64 48
```

Private key와 Webhook secret은 사용하지 않습니다. 네 값 모두 서버에서만 읽으므로 `NEXT_PUBLIC_`을 붙이지 않습니다.

### 3. 등록 위치

- **로컬**: `.env.local`에 추가하고 개발 서버를 다시 시작한 뒤 `http://localhost:3000`으로 접속합니다. 다른 포트를 쓰면 그 주소도 Callback URL에 추가합니다.
- **Vercel**: Project의 Settings → Environment Variables에서 **Production**에만 추가하고 다시 배포합니다. `SESSION_SECRET`은 로컬과 다른 값을 사용합니다. Preview 주소는 배포마다 달라지므로 Preview에는 추가하지 않습니다. 이때 Preview에서는 로그인 버튼이 표시되지 않습니다.
- **다른 도메인**: `https://{도메인}/api/auth/callback`을 Callback URL에 추가합니다.

Setup URL은 하나만 등록할 수 있어 로컬에서 앱을 설치하면 운영 주소로 이동합니다. 로컬 화면으로 돌아와 진행률을 다시 조회합니다.

## 저장소 파일 관리

내부 기획, 작업 계획, PR 초안은 `.local/`에 보관합니다. 스킬과 에이전트 설정, 실제 환경변수, 인증 파일, 개인 편집기 설정, 의존성, 캐시와 빌드 결과물은 `.gitignore`로 제외합니다.

`package-lock.json`, 빈 `.env.example`, 빌드 설정, CI와 PR 템플릿은 개발 환경 재현에 사용하므로 커밋합니다. 커밋 전 `git diff --cached`로 업로드할 파일과 내용을 확인합니다.

## Vercel 설정

GitHub 저장소를 연결하고 Framework Preset을 Next.js, Root Directory를 저장소 루트, Node.js를 24로 설정합니다. `GITHUB_TOKEN`을 서버 환경변수로 등록하면 README 카드 요청에도 더 높은 GitHub API 한도가 적용됩니다. `NEXT_PUBLIC_SITE_URL`이 없으면 Vercel 프로덕션 도메인을 카드 주소로 사용합니다.
