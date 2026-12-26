# contribfolio

공개 GitHub 데이터를 활용하는 오픈소스 기여 포트폴리오 서비스입니다.

GitHub 사용자명으로 공개 프로필과 외부 프로젝트별 PR·Merged PR·Issue 횟수, 원문으로 연결되는 상세 기여 이력을 확인할 수 있습니다. PR과 관련 Issue를 저장소별로 묶어 프로필 README에 넣을 클릭 가능한 카드 코드를 생성할 수 있습니다.

## 기술 스택

Next.js App Router, TypeScript, Tailwind CSS, shadcn/ui, Recharts, Octokit, Cheerio, Vercel.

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

| 변수                   | 용도                             | 필수 여부 |
| ---------------------- | -------------------------------- | --------- |
| `GITHUB_TOKEN`         | 서버의 GitHub API 요청 인증      | 선택      |
| `NEXT_PUBLIC_SITE_URL` | 공유 카드의 공개 HTTPS 루트 주소 | 선택      |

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

사용자를 검색하면 `/?user={username}` 대시보드가 열립니다. 왼쪽에는 프로필·기여 요약·프로젝트 목록이 고정되고, 오른쪽 **기여 활동** 탭에서 월별 이력을 필터링합니다. **README 만들기** 탭에서는 기여 선택 → 내용 편집 → 미리보기 → 설치하기 순서로 진행하며, 대표 PR 최대 6개와 관련 Issue 최대 6개를 직접 선택합니다. 미리 선택되는 항목은 없습니다. 같은 저장소의 기여를 묶고 저장소 이름만 표시합니다. 제목·설명·표시 순서를 편집할 수 있습니다.

카드는 GitHub Primer 색상을 사용하고, SVG 안의 `prefers-color-scheme`으로 보는 사람의 라이트·다크 테마에 맞춰 색이 바뀝니다. 병합된 PR은 GitHub 공식 Octicons의 보라색 `git-merge` 아이콘, 열린 PR·Issue는 초록색, 닫힌 항목은 회색으로 표시합니다. 아이콘 라이선스는 `THIRD_PARTY_NOTICES.md`에 포함합니다.

카드 이미지는 **사용자 프로필 저장소의 GitHub Actions**가 생성하고 커밋합니다. README는 저장소 안의 SVG 파일을 불러오므로 이미지를 다운로드하거나 직접 업로드하지 않습니다. 카드 표시와 갱신에 Vercel 카드 API를 사용하지 않습니다.

1. `username/username` 프로필 저장소를 준비합니다.
2. 웹에서 표시할 PR·Issue와 제목·설명을 선택합니다.
3. **Actions 코드 복사**를 누르고 프로필 저장소의 `.github/workflows/contribfolio.yml`에 붙여 넣어 저장합니다.
4. 프로필 저장소의 **Actions → Update contribfolio cards → Run workflow**를 처음 한 번 실행합니다.
5. 실행이 완료되면 **README 코드 복사**로 복사한 코드를 루트 `README.md`에 붙여 넣습니다. 코드 블록으로 감싸지 않습니다.

워크플로는 매일 18:17 UTC에 실행되도록 설정됩니다. GitHub 일정 실행은 지연될 수 있으며 기본 브랜치에 등록된 워크플로를 사용합니다. 설정한 PR의 병합 상태와 관련 Issue 상태를 다시 조회하고 이미지를 갱신합니다. 표시할 기여나 설명을 바꾸면 웹에서 Actions 코드를 다시 복사해 워크플로를 교체합니다.

### 이미지 삽입 방식

**저장소별 카드**를 선택하면 같은 저장소의 PR과 관련 Issue를 카드 한 장으로 묶습니다. 카드 상단에는 저장소 이름과 PR·병합·Issue 수가, 아래에는 항목마다 상태 아이콘·제목·번호·상태 배지가 한 줄로 표시됩니다. 설명을 입력한 항목만 설명 한 줄이 추가됩니다. 카드를 누르면 해당 저장소에서 내가 작성한 PR 목록으로 이동합니다. 한 줄을 넘는 제목과 설명은 말줄임표로 줄입니다. 이름이 같은 저장소도 소유자가 다르면 별도 카드로 저장됩니다. 관련 Issue는 직접 선택한 항목이며 자동으로 PR 연결 관계를 판정하지 않습니다. 마지막 PR을 해제하면 해당 저장소의 Issue 선택도 해제됩니다.

**전체 이미지 한 장**을 선택하면 다음 한 줄로 포트폴리오 전체를 표시합니다. 저장소별로 눌러서 이동하려면 저장소별 카드 방식을 선택합니다.

```md
![Open Source Contributions](./profile-contribfolio/contributions.svg)
```

생성 파일은 다음과 같습니다.

- `profile-contribfolio/contributions.svg`: 포트폴리오 전체 이미지
- `profile-contribfolio/{owner}/{repo}/card.svg`: 저장소별 카드

이전 버전의 워크플로가 만든 `repository.svg`, `pr-{number}.svg`, `issue-{number}.svg`는 새 README에서 사용하지 않습니다. 새 워크플로와 README 코드로 교체한 뒤 필요하면 직접 삭제합니다.

### Actions 인증과 실행

기본 설정은 GitHub가 워크플로마다 자동 발급하는 `${{ secrets.GITHUB_TOKEN }}`을 사용합니다. 공개 기여만 지원하며 사용자가 개인 토큰을 따로 발급할 필요 없습니다. `contents: write`는 생성된 이미지를 프로필 저장소에 커밋하기 위해 사용합니다. 커밋 단계는 `profile-contribfolio/`만 스테이징합니다. 브랜치 보호 규칙이나 조직 정책으로 자동 커밋이 제한되는 저장소는 별도 정책에 맞게 설정해야 합니다.

공개 저장소 여부와 PR 작성자를 확인한 뒤 선택한 PR·Issue를 직접 조회합니다. 삭제되거나 비공개가 된 항목은 워크플로를 실패시키며 해당 실행에서 이미지를 커밋하지 않습니다. 이전에 커밋된 이미지는 그대로 남아 있으므로 공개할 기여만 선택합니다. 선택한 항목만 집계하며 전체 생애 기여 수를 의미하지 않습니다.

Action은 Node.js 24와 기본 제공 모듈만 사용합니다. 사용자 저장소에서 npm 설치나 Next.js 서버 실행은 필요 없습니다. 웹에서 생성한 워크플로는 배포된 코드의 커밋 SHA에 고정됩니다. 로컬 편집기는 `actions-v1` 참조를 사용합니다.

### 기존 서버 카드와의 호환

기존 공개 SVG 카드 API와 URL은 유지합니다. 이전 README 코드가 서버 이미지를 사용하던 동작은 유지되며, 새로 복사하는 기본 코드는 GitHub Actions와 저장소 이미지 경로를 사용합니다. `NEXT_PUBLIC_SITE_URL`은 기존 서버 카드 주소에만 사용됩니다.

### 포트폴리오 API

- `GET /api/github/users/{username}/portfolio`: `{ "portfolio": { "username": "...", "prs": { "items": [], "coverage": {} }, "issues": { "items": [], "coverage": {} } }, "siteUrl": "https://public-service.example", "actionRef": "commit-sha" }` 형태로 선택 자료와 공개 카드 주소를 반환합니다. 공개 주소를 결정하지 못한 로컬 환경에서는 `siteUrl`이 `null`입니다. 기존 유형별 캐시를 재사용하며 쿼리는 지원하지 않습니다. PR 조회 실패는 오류 응답, Issue 조회 실패는 `unavailable`로 표시합니다.
- `GET /api/github/users/{username}/portfolio/issue?repository=owner/repo&number=123`: 공개 저장소 여부를 먼저 확인한 후 Issue의 공개 필드만 반환합니다. PR 번호를 Issue로 추가하거나 비공개·내부 저장소를 조회할 수 없습니다. 확인할 수 없으면 `404 ISSUE_NOT_FOUND`를 반환합니다.
- `GET /api/github/users/{username}/card?config=...&part=repository&repository=owner/repo`: 저장소 헤더 SVG를 반환합니다.
- `GET /api/github/users/{username}/card?config=...&part=entry&entry=...`: 개별 PR·Issue SVG를 반환합니다. 설정·대상·공개 소스·작성자를 검증하며, 잘못된 요청은 `400 INVALID_QUERY`, 확인할 수 없는 PR은 `404 CONTRIBUTION_NOT_FOUND`를 반환합니다. 사용자 토큰은 공유 코드에 포함하지 않습니다.

`/api/health`에서는 앱 상태를 확인할 수 있습니다.

## 저장소 파일 관리

내부 기획, 작업 계획, PR 초안은 `.local/`에 보관합니다. 스킬과 에이전트 설정, 실제 환경변수, 인증 파일, 개인 편집기 설정, 의존성, 캐시와 빌드 결과물은 `.gitignore`로 제외합니다.

`package-lock.json`, 빈 `.env.example`, 빌드 설정, CI와 PR 템플릿은 개발 환경 재현에 사용하므로 커밋합니다. 커밋 전 `git diff --cached`로 업로드할 파일과 내용을 확인합니다.

## Vercel 설정

GitHub 저장소를 연결하고 Framework Preset을 Next.js, Root Directory를 저장소 루트, Node.js를 24로 설정합니다. 토큰을 사용하는 경우 `GITHUB_TOKEN`을 서버 환경변수로 등록합니다.
