"use client";
import { Menu, Moon, Sun } from "lucide-react";
import { usePathname } from "next/navigation";
import { ThemeProvider, useTheme } from "next-themes";
import { useRef } from "react";
import { DesignSwitch } from "@/design/DesignSwitch";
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

/** The app's sign: a loupe over a curve. The same drawing as in the tab of the browser, under a name that the classic design does not use. */
const Mark = ({ size = 30 }: { size?: number }) => <img src="/kit/icons/charttrace.svg" alt="" width={size} height={size} className="mark" />;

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
        <div className={editing ? "top-row top-row-full" : "top-row wide"}>
          <a href="/" className="brand" translate="no">
            <Mark />
            {product.name}
          </a>
          <nav className="top-links" aria-label="Pages">
            <Links from={1} to={4} />
          </nav>
          <div className="top-tools">
            <DesignSwitch here="new" />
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
          <DesignSwitch here="new" row className="menu-design" />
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
