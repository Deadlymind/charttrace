import type { Metadata, Viewport } from "next";
import { Brygada_1918, Public_Sans } from "next/font/google";
import { DesignArrives } from "@/design/arrive";
import { Arrive } from "@/kit/Arrive";
import { Shell } from "./chrome";
import { LanguageRuntime } from "./language";
import { product } from "./product";
import "./globals.css";

// Only these letters are loaded in advance. The others, for example Cyrillic ones, come with the first page that needs them.
const display = Brygada_1918({ subsets: ["latin"], style: ["normal", "italic"], variable: "--font-display", display: "swap" });
const text = Public_Sans({ subsets: ["latin"], variable: "--font-text", display: "swap" });

const card = { url: "/social/en.png", width: 1200, height: 630, alt: product.headline };

export const metadata: Metadata = {
  metadataBase: new URL(product.url),
  title: `${product.name}: ${product.headline.toLowerCase()}`,
  description: product.about,
  alternates: { canonical: "/" },
  icons: { icon: [{ url: "/icon.svg", type: "image/svg+xml", sizes: "any" }], apple: "/icons/apple.png" },
  openGraph: { title: product.name, description: product.headline, url: product.url, siteName: product.name, type: "website", images: [card] },
  twitter: { card: "summary_large_image", images: [card] },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fffdfa" },
    { media: "(prefers-color-scheme: dark)", color: "#1d1c24" },
  ],
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${text.variable}`} suppressHydrationWarning>
      <head>
        <DesignArrives here="new" />
      </head>
      <body>
        <Arrive />
        <Shell>{children}</Shell>
        <LanguageRuntime />
      </body>
    </html>
  );
}
