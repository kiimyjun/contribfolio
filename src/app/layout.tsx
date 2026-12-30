import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "contribfolio · 오픈소스 기여 포트폴리오",
    template: "%s · contribfolio",
  },
  description:
    "공개 GitHub PR과 관련 Issue를 저장소별로 묶어 Markdown 한 줄로 README에 넣는 카드 서비스.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
