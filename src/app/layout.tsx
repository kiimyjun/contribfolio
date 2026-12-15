import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "contribfolio · 오픈소스 기여 포트폴리오",
    template: "%s · contribfolio",
  },
  description:
    "공개 GitHub 기여를 살펴보고 대표 PR을 프로필 README용 카드와 Markdown으로 만드는 포트폴리오 서비스.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
