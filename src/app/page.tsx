import { Badge } from "@/components/ui/badge";
import { ProfileSearch } from "@/components/profile-search";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-svh max-w-5xl flex-col px-6 py-10 sm:px-10">
      <header className="flex items-center justify-between border-b pb-6">
        <span className="text-xl font-bold tracking-tight">contribfolio</span>
        <Badge variant="secondary">공개 GitHub 데이터</Badge>
      </header>

      <section className="max-w-3xl pt-14 pb-10 sm:pt-20 sm:pb-12">
        <p className="mb-5 text-sm font-semibold tracking-widest text-primary">
          YOUR OPEN SOURCE FOOTPRINT
        </p>
        <h1 className="text-4xl leading-tight font-bold tracking-tight sm:text-6xl">
          오픈소스에 남긴 기여,
          <br />
          나만의 포트폴리오로.
        </h1>
        <p className="mt-7 max-w-xl text-lg leading-8 text-muted-foreground">
          다음 GitHub 뱃지까지의 진행도부터 프로젝트별 PR, Issue, Review까지.
          <br className="hidden sm:block" />
          흩어져 있던 기여 이력을 한곳에서 살펴보세요.
        </p>
      </section>

      <ProfileSearch />

      <section
        aria-label="준비 중인 기능"
        className="mt-12 grid gap-5 md:grid-cols-2"
      >
        <Card>
          <CardHeader>
            <Badge className="mb-3 w-fit">Achievements · 준비 중</Badge>
            <CardTitle>다음 등급까지 얼마나 남았을까?</CardTitle>
            <CardDescription>
              공개 활동을 바탕으로 뱃지의 다음 등급까지 필요한 횟수를 추정해요.
            </CardDescription>
          </CardHeader>
          <CardContent className="text-sm leading-6 text-muted-foreground">
            GitHub 내부 집계와 차이가 있을 수 있어요. 확인할 수 없는 조건은
            별도로 표시해요.
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <Badge variant="secondary" className="mb-3 w-fit">
              Review · 준비 중
            </Badge>
            <CardTitle>코드 리뷰도 함께 살펴봐요</CardTitle>
            <CardDescription>
              PR·Issue에 이어 외부 프로젝트에서 남긴 리뷰 이력도 모을
              예정이에요.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {["Review"].map((label) => (
              <Badge key={label} variant="outline">
                {label}
              </Badge>
            ))}
          </CardContent>
        </Card>
      </section>

      <footer className="mt-auto pt-14 text-sm leading-6 text-muted-foreground">
        공개 정보만 조회해요. PR·Issue는 수집 범위 내에서 집계하고, Review와
        Achievements 분석은 준비 중이에요.
      </footer>
    </main>
  );
}
