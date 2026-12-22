import type { Metadata } from "next";
import { product } from "./product";

/** Title, description and share card of one of the smaller pages. */
export function pageMetadata(path: string, label: string, description: string): Metadata {
  const title = `${label} · ${product.name}`;
  const card = { url: "/social/en.png", width: 1200, height: 630, alt: product.headline };
  return { title, description, alternates: { canonical: path }, openGraph: { title, description, url: path, siteName: product.name, type: "website", images: [card] }, twitter: { card: "summary_large_image", images: [card] } };
}
