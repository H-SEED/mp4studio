import type { Metadata } from "next";
import { Inter } from "next/font/google";

import "./globals.css";

const inter = Inter({
  variable: "--font-geist",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Video Editor — 스트림 편집 & 다운로드",
  description: "다크 네온 UI 기반 비디오 편집 웹 서비스",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko" className="dark">
      <body
        className={`${inter.variable} min-h-screen antialiased`}
      >
        <div className="fixed inset-0 -z-10 bg-black bg-topo bg-topo" />
        <div className="fixed inset-0 -z-10 bg-[radial-gradient(ellipse_at_center,rgba(0,255,102,0.07)_0%,transparent_55%)]" />
        {children}
      </body>
    </html>
  );
}