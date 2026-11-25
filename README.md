# contribfolio

공개 GitHub 데이터로 Achievements의 다음 등급까지 남은 횟수를 추정하고, 외부 프로젝트별 PR·Merged PR·Issue·Review와 상세 기여 이력을 보여주는 서비스입니다.

현재는 Phase 2.4 초기 소스입니다. 소개 화면과 `/api/health`, shadcn/ui 기본 컴포넌트 및 서버 전용 Octokit 클라이언트를 준비했습니다. 사용자 검색과 실제 데이터 집계는 후속 단계에서 구현합니다.

관리 저장소: [kiimyjun/contribfolio](https://github.com/kiimyjun/contribfolio)

개발 기준 경로: `/Users/khj/Desktop/contribfolio`

## 처음 시작하기

Node.js 24와 npm, Git, GitHub CLI가 필요합니다. Node.js 26도 허용하지만 CI와 Vercel은 24를 기준으로 합니다.

```bash
cd /Users/khj/Desktop/contribfolio
npm run setup
```

이 명령은 아래 작업을 순서대로 진행하며, 실패한 단계에서 중단합니다.

1. 의존성을 설치하고 생성한 package-lock.json만 별도 커밋합니다.
2. ESLint, TypeScript 검사, 프로덕션 빌드를 실행합니다.
3. GitHub CLI 인증 상태를 확인합니다. 필요한 경우 브라우저 로그인을 시작합니다.
4. 지정된 `kiimyjun/contribfolio` 저장소에 접근할 수 있는지와 Private 여부를 확인합니다.
5. main과 chore/initial-setup 브랜치를 푸시하고 Draft PR을 생성합니다.

기존 origin이 다른 저장소를 가리키거나 대상 저장소가 Public이면 중단합니다. 기존 원격 이력은 강제로 덮어쓰지 않습니다. 앱의 API 토큰을 GitHub CLI에서 가져오거나 파일로 자동 저장하지 않습니다.

설치와 검증을 수동으로 진행하려면:

```bash
npm install
npm run check
git add package-lock.json
git commit -m "chore: lock project dependencies"
npm run setup:github
```

## 로컬 개발

```bash
cp .env.example .env.local
npm run dev
```

`http://localhost:3000`에서 소개 화면, `/api/health`에서 상태 응답을 확인합니다. `.env.local`이 이미 있으면 복사하지 말고 기존 파일을 수정합니다.

`GITHUB_TOKEN`은 선택 사항입니다. 토큰이 없으면 REST 공개 요청에 낮은 호출 한도가 적용되며, 이후 GraphQL 기반 조회에는 서버 토큰이 필요할 수 있습니다. 공개 데이터 조회에 필요한 최소 권한을 사용합니다. `NEXT_PUBLIC_` 접두어를 붙이지 않고, 토큰을 브라우저 코드·응답·로그·Git에 포함하지 않습니다. `.env.local`은 Git에서 제외됩니다.

```dotenv
GITHUB_TOKEN=
```

## 주요 명령

| 명령 | 기능 |
| --- | --- |
| npm run dev | 로컬 개발 서버 |
| npm run check | ESLint, 타입 검사, 프로덕션 빌드 |
| npm run format | 코드 포맷 |
| npm run setup | 설치, 검증, GitHub 초기 연결 |
| npm run setup:github | 설치 및 lockfile 커밋 후 GitHub 연결 재시도 |

## 구조

| 경로 | 역할 |
| --- | --- |
| src/app | App Router 페이지와 API |
| src/components/ui | shadcn/ui 방식의 로컬 컴포넌트 |
| src/lib/server | 클라이언트에서 가져올 수 없는 서버 코드 |
| src/lib/server/github/client.ts | 서버 전용 Octokit 생성 |
| docs/PROJECT.md | MVP 범위, 집계 정의, 다음 작업 |
| .github/workflows/ci.yml | PR 및 main CI |

Cheerio와 Recharts는 의존성에 포함하고 실제 수집기와 차트는 후속 기능에서 연결합니다. 캐싱과 페이지네이션도 데이터 API 구현 단계에서 적용합니다.

## Git 개발 흐름

초기 PR 검토와 병합 이후 기능별로 브랜치를 만듭니다.

```bash
git switch main
git pull --ff-only
git switch -c feat/user-search
```

수정 후 검사, 커밋, 푸시, PR을 진행합니다.

```bash
npm run check
git add src
git commit -m "feat: add public GitHub user search"
git push -u origin feat/user-search
gh pr create --base main
```

## Vercel

초기 PR을 병합한 뒤 GitHub Private 저장소를 Vercel에 연결합니다. Framework Preset은 Next.js, Root Directory는 저장소 루트, Node.js는 24로 지정합니다. `GITHUB_TOKEN`을 Vercel의 서버 환경변수로 등록하고 배포합니다. 현재 단계에서는 배포를 생성하지 않습니다.

## 참고

- [Next.js 설치](https://nextjs.org/docs/app/getting-started/installation)
- [shadcn/ui Next.js 설정](https://ui.shadcn.com/docs/installation/next)
- [Octokit](https://github.com/octokit/octokit.js)

## 현재 환경에서의 제한

초기 작업 환경에서는 registry.npmjs.org와 api.github.com의 주소 조회가 실패했습니다. origin은 지정된 저장소 주소로 설정했지만 의존성 설치, package-lock.json 생성, 전체 검사, GitHub 인증·접근 권한 확인, 푸시·PR 생성은 아직 완료되지 않았습니다. 네트워크에 연결된 터미널에서 `npm run setup`을 실행한 결과로 최종 확인해야 합니다.
