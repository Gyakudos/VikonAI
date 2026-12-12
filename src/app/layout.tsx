import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import type { ReactNode } from "react";

import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Vikon Studio — AI Video Generation",
  description:
    "Turn a sentence into a cinematic clip with Luma Ray 3.2 or your own self-hosted worker. Text or image to video, camera moves, and a local screening room.",
  applicationName: "Vikon Studio",
  openGraph: {
    title: "Vikon Studio — AI Video Generation",
    description:
      "Turn a sentence into a cinematic clip with Luma Ray 3.2.",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#050508",
  colorScheme: "dark",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-[#050508] font-sans text-zinc-100">
        {children}
      </body>
    </html>
  );
}
