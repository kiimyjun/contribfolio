# contribfolio

공개 GitHub 데이터를 활용하는 오픈소스 기여 포트폴리오 서비스입니다.

GitHub 사용자명으로 공개 프로필과 외부 프로젝트별 PR·Merged PR·Issue 횟수, 원문으로 연결되는 상세 기여 이력을 확인할 수 있습니다. 대표 PR을 골라 프로필 README에 넣을 카드 이미지와 Markdown 코드를 생성할 수 있습니다.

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

| 변수           | 용도                        | 필수 여부 |
| -------------- | --------------------------- | --------- |
| `GITHUB_TOKEN` | 서버의 GitHub API 요청 인증 | 선택      |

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

사용자를 검색한 뒤 **README 만들기**를 누르면 수집한 최신 외부 PR 최대 200건에서 대표 PR을 최대 6개 선택할 수 있습니다. 기본적으로 병합된 PR을 최대 3개 선택하며, 병합된 PR이 없으면 다른 상태의 PR을 선택합니다. 검색·병합 필터, 표시 제목·기여 설명 편집과 순서 변경을 지원합니다. 편집 내용은 브라우저의 현재 화면에만 유지됩니다.

미리보기와 다운로드 이미지는 웹의 남색 배경·민트색 강조·카드 구성을 따르는 동일한 SVG입니다. 이미지의 프로젝트·PR·Merged PR 수는 **선택한 PR만** 집계하며, 병합 여부를 확인할 수 없는 PR이 있으면 병합 합계는 `—`로 표시합니다. 원본 수집 시각과 일부 수집 여부를 표시하며, 긴 제목·설명은 이미지에서 줄여 표시합니다. Markdown에는 전체 편집 내용과 개별 원문 PR 링크가 포함됩니다.

1. **카드 이미지 다운로드**로 `contribfolio-{username}.svg`를 받습니다.
2. 사용자명과 같은 이름의 공개 프로필 저장소 `{username}/{username}`의 `assets/contribfolio-{username}.svg`에 이미지를 업로드합니다.
3. **README 코드 복사**로 받은 Markdown을 같은 저장소 루트의 `README.md`에 붙여 넣습니다.

생성 결과는 생성 시점의 자료이며 자동 갱신되지 않습니다. 갱신하려면 이미지와 코드를 다시 생성해 교체합니다. README를 직접 수정하거나 저장소에 파일을 자동 업로드하지 않습니다. 별도의 서비스 배포 주소나 사용자 토큰 없이 다운로드 파일의 상대 경로를 사용합니다. 자동 복사를 사용할 수 없는 환경에서는 코드 상자에서 직접 복사할 수 있습니다.

`GET /api/github/users/{username}/portfolio`는 `{ "portfolio": { "username": "...", "prs": { "items": [], "coverage": {} } } }` 형태로 공개 PR 선택 자료를 반환합니다. 상세 이력 페이지·필터와 독립적이며, 기여 API와 같은 사용자명·유형별 300초 캐시를 재사용합니다. 쿼리 매개변수는 지원하지 않습니다. PR 조회 실패는 오류 응답으로 반환하며, 없는 기여를 0건으로 만들지 않습니다. 상태 코드는 프로필 API와 같습니다.

`/api/health`에서는 앱 상태를 확인할 수 있습니다.

## 저장소 파일 관리

내부 기획, 작업 계획, PR 초안은 `.local/`에 보관합니다. 스킬과 에이전트 설정, 실제 환경변수, 인증 파일, 개인 편집기 설정, 의존성, 캐시와 빌드 결과물은 `.gitignore`로 제외합니다.

`package-lock.json`, 빈 `.env.example`, 빌드 설정, CI와 PR 템플릿은 개발 환경 재현에 사용하므로 커밋합니다. 커밋 전 `git diff --cached`로 업로드할 파일과 내용을 확인합니다.

## Vercel 설정

GitHub 저장소를 연결하고 Framework Preset을 Next.js, Root Directory를 저장소 루트, Node.js를 24로 설정합니다. 토큰을 사용하는 경우 `GITHUB_TOKEN`을 서버 환경변수로 등록합니다.
