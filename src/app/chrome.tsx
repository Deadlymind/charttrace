"use client";
import { Menu, Moon, Sun } from "lucide-react";
import { usePathname } from "next/navigation";
import { ThemeProvider, useTheme } from "next-themes";
import { useRef } from "react";
import { Kit, LoadoutButton } from "@/kit";
import { LanguageMenu } from "./language";
import { product } from "./product";

export const pages = [
  { href: "/", title: "Home" },
  { href: "/editor/", title: "Editor" },
  { href: "/guide/", title: "How it works" },
  { href: "/faq/", title: "FAQ" },
  { href: "/privacy/", title: "Privacy" },
];

/** The app's sign: a loupe over a curve. The same drawing as in the tab of the browser. */
export function Mark({ size = 30 }: { size?: number }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true" className="mark">
      <rect width="48" height="48" rx="11" fill="#f0935a" />
      <path d="M30.5 30.5L40 40" fill="none" stroke="#2a2932" strokeWidth="7.5" strokeLinecap="round" />
      <circle cx="20.5" cy="20.5" r="12" fill="#fff" stroke="#2a2932" strokeWidth="5" />
      <path d="M13.5 25c4 1 5.5-7 9-6 3 .8 3.5 2.5 6 .5S33 12 40.5 9" fill="none" stroke="#f0935a" strokeWidth="10.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M13.5 25c4 1 5.5-7 9-6 3 .8 3.5 2.5 6 .5S33 12 40.5 9" fill="none" stroke="#1d50bf" strokeWidth="4.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ThemeButton() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <button type="button" className="icon-button" aria-label="Toggle theme" onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
      <Sun size={19} strokeWidth={1.9} className="for-dark" aria-hidden="true" />
      <Moon size={19} strokeWidth={1.9} className="for-light" aria-hidden="true" />
    </button>
  );
}

function Links({ from = 0, to = pages.length, onFollow }: { from?: number; to?: number; onFollow?: () => void }) {
  const here = usePathname().replace(/\/?$/, "/");
  return pages.slice(from, to).map(({ href, title }) => (
    <a key={href} href={href} aria-current={here === href ? "page" : undefined} onClick={onFollow}>
      {title}
    </a>
  ));
}

function Frame({ children }: { children: React.ReactNode }) {
  const menu = useRef<HTMLDivElement>(null);
  const editing = usePathname().startsWith("/editor");
  return (
    <>
      <a href="#workspace" className="skip">
        {editing ? "Skip to workspace" : "Skip to content"}
      </a>
      <header className="top">
        <div className={editing ? "top-row top-row-wide" : "top-row"}>
          <a href="/" className="brand" translate="no">
            <Mark />
            {product.name}
          </a>
          <nav className="top-links" aria-label="Pages">
            <Links from={1} to={4} />
          </nav>
          <div className="top-tools">
            <LanguageMenu />
            <ThemeButton />
            <button type="button" className="icon-button only-small" aria-label="Menu" popoverTarget="page-menu">
              <Menu size={20} strokeWidth={1.9} aria-hidden="true" />
            </button>
            <LoadoutButton />
          </div>
        </div>
        <div ref={menu} id="page-menu" popover="auto" className="page-menu">
          <nav aria-label="Menu">
            <Links onFollow={() => menu.current?.hidePopover()} />
          </nav>
        </div>
      </header>
      <main id="workspace" tabIndex={-1}>
        {children}
      </main>
      <footer className="foot">
        <div className="wide foot-row">
          <p>Files stay on your device</p>
          <nav aria-label="More">
            <a href="/privacy/">Privacy</a>
            <a href="/faq/">FAQ</a>
            <a href={product.source}>View source</a>
            <a href="https://deadlymind.com/en/loadout" translate="no">
              Loadout
            </a>
          </nav>
        </div>
      </footer>
    </>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" disableTransitionOnChange>
      <Frame>{children}</Frame>
      <Kit app="charttrace" pages={pages} />
    </ThemeProvider>
  );
}
