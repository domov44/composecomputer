import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Curtain from "@/components/curtain/Curtain";
import { Outline } from "@/components/part/Outlines";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata = {
  title: 'Template',
  description: 'Hey'
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <Curtain drawings={["motherboard", "gpu", "psu"].map((id) => <Outline key={id} id={id} />)}>{children}</Curtain>
      </body>
    </html>
  );
}
