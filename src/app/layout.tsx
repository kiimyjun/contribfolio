import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "contribfolio · 오픈소스 기여 포트폴리오",
    template: "%s · contribfolio",
  },
  description:
    "공개 GitHub 데이터로 살펴보는 Achievements 진행도와 프로젝트별 오픈소스 기여 이력.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
