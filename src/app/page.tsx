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
          프로젝트별 PR·Issue를 살펴보고, 대표 기여를 README 카드로 만드세요.
          <br className="hidden sm:block" />
          Actions를 한 번 설정하면 내 저장소의 기여 카드가 매일 갱신돼요.
        </p>
      </section>

      <ProfileSearch />

      <section
        aria-label="서비스 기능"
        className="mt-12 grid gap-5 md:grid-cols-2"
      >
        <Card>
          <CardHeader>
            <Badge className="mb-3 w-fit">README Portfolio</Badge>
            <CardTitle>내 기여를 프로필에 보여주세요</CardTitle>
            <CardDescription>
              대표 PR과 관련 Issue를 고르고 제목·설명을 편집해 기여 카드를
              만들어요.
            </CardDescription>
          </CardHeader>
          <CardContent className="text-sm leading-6 text-muted-foreground">
            저장소별로 묶인 무채색 카드에서 원문으로 바로 이동해요. GitHub
            Actions가 SVG 이미지를 생성하고 내 저장소에 보관해요.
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
        공개 정보만 조회해요. PR·Issue는 수집 범위 내에서 집계해요. README
        카드는 GitHub Actions로 매일 갱신되며, Review 집계는 준비 중이에요.
      </footer>
    </main>
  );
}
