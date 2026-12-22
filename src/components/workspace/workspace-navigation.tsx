"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, Bot, Cable, ChevronDown, FileText, Globe, House, Layers, LayoutGrid, ListChecks, Menu, Plug, Search, Settings, Sparkle, type LucideIcon, MapPin, Compass, ShieldCheck } from "lucide-react";
import { NAV_ACCOUNT, NAV_GROUPS, activeNavHref, isSection, type NavIcon, type NavItem } from "@/lib/dashboard/nav";

/** The WordPress mark: a W in a circle (lucide has no brand icons). */
function WordPressMark({ size = 19 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M5.6 8.5 9.2 17l2.8-7 2.8 7 3.6-8.5" /></svg>;
}

const ICONS: Record<NavIcon, LucideIcon | typeof WordPressMark> = {
  workspace: House, websites: Globe, reports: FileText, seo: Search, domain: ShieldCheck, local: MapPin, technical: Layers, ai: Sparkle, agent: Bot, connect: Cable, google: BookOpen, bing: Compass, plan: ListChecks, tools: LayoutGrid, wordpress: WordPressMark, integrations: Plug, account: Settings,
};
/** Icons drawn in the accent colour; the rest use the text colour. */
const ACCENT = new Set<NavIcon>(["workspace", "seo", "domain", "local", "technical", "ai", "agent", "google", "bing"]);

function NavIconMark({ name }: { name: NavIcon }) {
  const Icon = ICONS[name];
  return <span className={`ws2-nav-icon${ACCENT.has(name) ? " is-accent" : ""}`} aria-hidden="true"><Icon size={19} /></span>;
}

export function WorkspaceNavigation({ siteCount }: { siteCount: number | null }) {
  const pathname = usePathname();
  const active = activeNavHref(pathname);
  // The phone menu is remembered per page, so it closes by itself after you pick one.
  const [menuOn, setMenuOn] = useState<string | null>(null);
  const menuOpen = menuOn === pathname;
  const currentLabel = [...NAV_GROUPS.flatMap((group) => group.entries.flatMap((entry) => (isSection(entry) ? entry.children : [entry]))), NAV_ACCOUNT].find((item) => item.href === active)?.label ?? "Menu";
  const [closed, setClosed] = useState<Record<string, boolean>>({});

  const link = (item: NavItem, className: string) => {
    const current = active === item.href;
    return <Link href={item.href} key={item.href} aria-current={current ? "page" : undefined} className={`${className}${current ? " is-current" : ""}`}>
      {item.icon && <NavIconMark name={item.icon} />}<span className="ws2-nav-text">{item.label}</span>
      {item.href === "/dashboard/websites" && <span className="ws2-nav-count">{siteCount ?? "—"}</span>}
    </Link>;
  };

  return <>
    <button type="button" className="ws2-menu-button" aria-expanded={menuOpen} aria-controls="workspace-menu" onClick={() => setMenuOn(menuOpen ? null : pathname)} onKeyDown={(event) => { if (event.key === "Escape") setMenuOn(null); }}><Menu size={17} aria-hidden="true" />{currentLabel}</button>
    <nav id="workspace-menu" className={`ws2-nav${menuOpen ? " is-open" : ""}`} aria-label="Workspace" onClick={(event) => { if ((event.target as HTMLElement).closest("a")) setMenuOn(null); }} onKeyDown={(event) => { if (event.key === "Escape") setMenuOn(null); }}>
    {NAV_GROUPS.map((group) => <div className="ws2-nav-group" key={group.key}>
      {group.label && <p className="ws2-nav-label">{group.label}</p>}
      {group.entries.map((entry) => {
        if (!isSection(entry)) return link(entry, "ws2-nav-link");
        const open = !closed[entry.key];
        const holdsCurrent = entry.children.some((child) => child.href === active);
        return <Fragment key={entry.key}>
          <button type="button" className={`ws2-nav-link ws2-nav-toggle${!open && holdsCurrent ? " is-current" : ""}`} aria-expanded={open} aria-controls={`nav-${entry.key}`} onClick={() => setClosed((state) => ({ ...state, [entry.key]: open }))}>
            <NavIconMark name={entry.icon} /><span className="ws2-nav-text">{entry.label}</span><ChevronDown size={16} className="ws2-nav-chevron" aria-hidden="true" />
          </button>
          <div className="ws2-nav-children" id={`nav-${entry.key}`} hidden={!open}>{entry.children.map((child) => link(child, "ws2-nav-child"))}</div>
        </Fragment>;
      })}
    </div>)}
    {link(NAV_ACCOUNT, "ws2-nav-link ws2-nav-account")}
    </nav>
  </>;
}
