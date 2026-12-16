import { LayoutDashboard, RefreshCw, SquareMousePointer } from "lucide-react";
import type { ComponentType, SVGProps } from "react";
import { Logo } from "@/components/logo";
import { SearchForm } from "@/components/search-form";

const features: {
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  title: string;
  body: string;
}[] = [
  {
    icon: LayoutDashboard,
    title: "기여 대시보드",
    body: "내 소유가 아닌 공개 저장소에 남긴 PR·Issue를 프로젝트별로 모아 한눈에 봐요.",
  },
  {
    icon: SquareMousePointer,
    title: "README 카드",
    body: "대표 기여를 골라 제목과 설명을 다듬고, 원문으로 이어지는 카드를 만들어요.",
  },
  {
    icon: RefreshCw,
    title: "매일 자동 갱신",
    body: "GitHub Actions를 한 번 설정하면 카드 이미지가 내 저장소에서 매일 갱신돼요.",
  },
];

export function Landing({
  error,
  defaultValue,
}: {
  error?: string;
  defaultValue?: string;
}) {
  return (
    <div className="relative isolate flex min-h-svh flex-col overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 -top-40 -z-10 h-[640px] bg-[radial-gradient(50%_60%_at_50%_30%,rgba(163,113,247,0.22),transparent_70%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(to_right,rgba(255,255,255,0.035)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.035)_1px,transparent_1px)] [mask-image:radial-gradient(70%_50%_at_50%_0%,black,transparent)] bg-[size:48px_48px]"
      />

      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-5">
        <Logo />
        <span className="hidden rounded-full border bg-card/60 px-3 py-1 text-xs text-muted-foreground sm:inline">
          공개 GitHub 데이터 · 로그인 불필요
        </span>
      </header>

      <main className="mx-auto w-full max-w-3xl px-6 pt-16 pb-20 text-center sm:pt-24">
        <p className="mx-auto inline-flex items-center gap-2 rounded-full border bg-card/60 px-3 py-1 text-xs font-medium text-muted-foreground">
          <span className="size-1.5 rounded-full bg-merged" />
          Open source contribution portfolio
        </p>
        <h1 className="mt-6 text-4xl leading-[1.15] font-bold tracking-tight text-balance sm:text-6xl">
          오픈소스에 남긴 기여,
          <br />
          <span className="bg-gradient-to-r from-foreground via-[#d8c6ff] to-merged bg-clip-text text-transparent">
            나만의 포트폴리오로.
          </span>
        </h1>
        <p className="mx-auto mt-6 max-w-xl text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">
          사용자명만 입력하면 프로젝트별 PR·Issue 대시보드가 열려요. 대표 기여는
          README 카드로 만들어 프로필에 바로 붙일 수 있어요.
        </p>
        <SearchForm
          variant="hero"
          initialError={error}
          defaultValue={defaultValue}
          className="mx-auto mt-10 max-w-xl"
        />
      </main>

      <section
        aria-label="서비스 기능"
        className="mx-auto grid w-full max-w-5xl gap-4 px-6 pb-20 sm:grid-cols-3"
      >
        {features.map(({ icon: Icon, title, body }) => (
          <article
            key={title}
            className="rounded-xl border bg-card/70 p-5 backdrop-blur"
          >
            <span className="flex size-9 items-center justify-center rounded-lg border bg-secondary">
              <Icon aria-hidden="true" className="size-4" />
            </span>
            <h2 className="mt-4 text-sm font-semibold">{title}</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              {body}
            </p>
          </article>
        ))}
      </section>

      <footer className="mt-auto border-t">
        <p className="mx-auto max-w-6xl px-6 py-6 text-xs leading-5 text-muted-foreground">
          공개 정보만 조회해요. PR·Issue는 수집 범위 내에서 집계하며, 코드 리뷰
          집계는 준비 중이에요.
        </p>
      </footer>
    </div>
  );
}
