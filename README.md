# contribfolio

공개 GitHub 데이터를 활용하는 오픈소스 기여 포트폴리오 서비스입니다.

현재 소개 화면과 상태 확인 API(`/api/health`), 기본 UI 컴포넌트, 서버 전용 Octokit 클라이언트를 포함합니다.

## 기술 스택

Next.js App Router, TypeScript, Tailwind CSS, shadcn/ui, Recharts, Octokit, Cheerio, Vercel.

## 로컬 실행

Node.js 24와 npm을 기준으로 하며 Node.js 26도 지원합니다.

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

| 명령                   | 기능                             |
| ---------------------- | -------------------------------- |
| `npm run dev`          | 개발 서버 실행                   |
| `npm run lint`         | ESLint 검사                      |
| `npm run typecheck`    | TypeScript 검사                  |
| `npm run build`        | 프로덕션 빌드                    |
| `npm start`            | 프로덕션 서버 실행               |
| `npm run check`        | ESLint, 타입 검사, 프로덕션 빌드 |
| `npm run format:check` | 코드 포맷 검사                   |

## 구조

| 경로                       | 역할                                    |
| -------------------------- | --------------------------------------- |
| `src/app`                  | App Router 페이지와 API                 |
| `src/components/ui`        | 기본 UI 컴포넌트                        |
| `src/lib/server`           | 서버 전용 환경변수 및 GitHub 클라이언트 |
| `.github/workflows/ci.yml` | PR 및 main 검사                         |

## 저장소 파일 관리

내부 기획, 작업 계획, PR 초안은 `.local/`에 보관합니다. 스킬과 에이전트 설정, 실제 환경변수, 인증 파일, 개인 편집기 설정, 의존성, 캐시와 빌드 결과물은 `.gitignore`로 제외합니다.

`package-lock.json`, 빈 `.env.example`, 빌드 설정, CI와 PR 템플릿은 개발 환경 재현에 사용하므로 커밋합니다. 커밋 전 `git diff --cached`로 업로드할 파일과 내용을 확인합니다.

## Vercel 설정

GitHub 저장소를 연결하고 Framework Preset을 Next.js, Root Directory를 저장소 루트, Node.js를 24로 설정합니다. 토큰을 사용하는 경우 `GITHUB_TOKEN`을 서버 환경변수로 등록합니다.
