# contribfolio

## 현재 단계

Phase 2.4: 작업 폴더 확인, 프로젝트 초기화, 개발 환경 설정, Private GitHub 저장소 및 PR 흐름 연결.

개발 기준 경로: `/Users/khj/Desktop/contribfolio`

관리 저장소: https://github.com/kiimyjun/contribfolio

기본 소스 작성과 로컬 Git 초기화를 진행한다. 의존성 설치, lockfile 생성, 전체 검사, GitHub 연결은 실제 실행 결과로 완료 여부를 판단한다.

## MVP 범위

- 로그인과 DB 없이 공개 GitHub 사용자명으로 검색한다.
- GitHub Achievements의 현재 표시와 다음 등급까지 남은 횟수를 추정한다.
- 외부 프로젝트별 PR, Merged PR, Issue, Review 횟수와 상세 기여 이력을 제공한다.
- API 토큰은 서버에서만 사용한다.
- 서버 캐싱과 페이지네이션으로 요청량을 제한한다.
- 추정치, 조회 범위, 집계 시점과 누락 가능성을 표시한다.

## 스택

Next.js App Router, TypeScript, Tailwind CSS, shadcn/ui, Recharts, Octokit, Cheerio, Vercel.

개발 및 CI 기준은 Node.js 24, 패키지 관리자는 npm이다. 현재 설치된 Node.js 26도 허용하며 배포 시에는 Node.js 24를 선택한다. package-lock.json은 설치 성공 후 생성하고 커밋한다.

## 데이터와 집계 원칙

- 공개 데이터만 수집한다. 토큰이 비공개 저장소에 접근할 수 있어도 비공개 데이터를 집계하거나 응답으로 전달하지 않는다.
- 외부 프로젝트의 기본 정의는 저장소 소유자가 조회 사용자 개인 계정과 다른 프로젝트다. 조직 저장소는 포함하되 소속 조직인지 확인할 수 없는 한 독립적인 외부 기여로 단정하지 않는다.
- 공개 저장소와 오픈소스 저장소를 구분한다. 라이선스를 확인할 수 없는 저장소에는 오픈소스 여부를 단정하지 않는 안내를 표시한다.
- PR은 작성한 PR 전체, Merged PR은 그중 병합된 PR이다. 두 값은 중복 관계이며 합산하지 않는다.
- Issue는 작성한 이슈이며 PR을 제외한다. 댓글은 Issue 횟수에 포함하지 않는다.
- Review는 제출된 리뷰 이벤트 기준이며 일반 PR 댓글과 구분한다. 같은 PR의 여러 리뷰는 별도 이벤트로 집계한다.
- 기여 항목에는 저장소, 제목, 유형, 상태, 활동 시각, 원문 URL을 포함한다.
- Achievements는 공식 진행도 API가 있다고 가정하지 않는다. 공개 표시 파싱과 활동 기반 추정을 분리하고, 공식 기준을 확인할 수 없거나 숨겨진 조건이 있으면 남은 횟수를 확정하지 않는다.
- 공개 활동만으로 비공개 활동을 포함하는 뱃지 진행도를 정확하게 복원할 수 없다. 수집 불가 상태를 0으로 처리하지 않는다.

## 다음 구현 순서

1. 공개 사용자 검색과 프로필 API: 입력 검증, 오류 응답, 서버 캐싱.
2. 외부 프로젝트별 PR·Merged PR·Issue 집계와 페이지네이션.
3. Review 집계 및 상세 이력: 집계 단위 검증, API 제한과 수집 범위 안내.
4. Achievements 공개 표시 파싱과 등급별 추정: 근거와 추정 불가 상태 표시.
5. 검색·결과 UI, Recharts 차트, Vercel 배포 검증.

## Git 흐름

- Private 저장소를 유지한다.
- main은 초기 기준 커밋에서 시작한다.
- 초기 설정은 chore/initial-setup 브랜치와 Draft PR로 검토한다.
- 이후 기능은 feat/user-search, feat/contributions, feat/achievements 등으로 나눈다.
- 기능 PR은 CI 결과를 확인한 뒤 병합한다. 자동 병합과 강제 푸시는 사용하지 않는다.
