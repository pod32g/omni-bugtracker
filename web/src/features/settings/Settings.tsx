import { Fragment } from "react";
import { useQuery } from "@tanstack/react-query";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { api } from "../../lib/api";

// Settings used to be one scrolling column of eight cards, which worked while there
// were three. Sections are routed (/settings/<slug>) so a link goes to the thing
// rather than to the top of everything, and so the page only fetches what it shows —
// the operations poll and the audit query no longer run for someone editing their
// notification preferences.

type Access = "all" | "manage" | "admin";

export interface SettingsSection {
  slug: string;
  label: string;
  group: string;
  access: Access;
}

export const SETTINGS_SECTIONS: SettingsSection[] = [
  { slug: "profile", label: "Profile", group: "Account", access: "all" },
  { slug: "notifications", label: "Notifications", group: "Account", access: "all" },
  { slug: "tokens", label: "API tokens", group: "Account", access: "all" },
  { slug: "views", label: "Saved views", group: "Account", access: "all" },
  { slug: "labels", label: "Labels", group: "Workspace", access: "manage" },
  { slug: "automation", label: "Automation", group: "Workspace", access: "manage" },
  { slug: "webhooks", label: "Webhooks", group: "Workspace", access: "manage" },
  { slug: "members", label: "Members", group: "Workspace", access: "admin" },
  { slug: "integrations", label: "Integrations", group: "Operations", access: "admin" },
  { slug: "archive", label: "Auto-archive", group: "Operations", access: "admin" },
  { slug: "operations", label: "Operations", group: "Operations", access: "admin" },
  { slug: "audit", label: "Audit log", group: "Operations", access: "admin" },
];

const MANAGE_ROLES = ["owner", "admin", "maintainer"];
const ADMIN_ROLES = ["owner", "admin"];

export function canAccess(section: SettingsSection, role?: string): boolean {
  switch (section.access) {
    case "admin":
      return ADMIN_ROLES.includes(role ?? "");
    case "manage":
      return MANAGE_ROLES.includes(role ?? "");
    default:
      return true;
  }
}

export function Settings() {
  const me = useQuery({ queryKey: ["me"], queryFn: () => api.me() });
  const role = me.data?.role;
  const { pathname } = useLocation();

  const visible = SETTINGS_SECTIONS.filter((s) => canAccess(s, role));
  const groups = visible.reduce<Record<string, SettingsSection[]>>((acc, s) => {
    (acc[s.group] ??= []).push(s);
    return acc;
  }, {});
  const current = visible.find((s) => pathname === `/settings/${s.slug}`);

  return (
    <div>
      <div className="sticky top-0 z-10 flex flex-col gap-1.5 border-b border-subtle bg-surface px-4 pb-5 pt-7 backdrop-blur md:px-9">
        <h1 className="o-page-header__title">Settings</h1>
        <p className="o-page-header__lead text-sm">
          {current ? `${current.group} · ${current.label}` : "Account · Workspace · Operations"}
        </p>
      </div>

      <div className="flex flex-col gap-6 px-4 py-8 md:flex-row md:gap-9 md:px-9">
        {/* On a phone the rail becomes a scrolling strip of links rather than a
            column that pushes the actual settings off the first screen. */}
        {/* Omni UI's section nav, in its link form: NavLink sets aria-current="page" on the
            current section. Below md it is one scrolling row, group names hidden. */}
        <nav
          aria-label="Settings"
          className="o-section-nav -mx-4 shrink-0 flex-row overflow-x-auto px-4 md:sticky md:top-[104px] md:mx-0 md:w-48 md:flex-col md:self-start md:overflow-visible md:px-0"
        >
          {Object.entries(groups).map(([group, sections]) => (
            <Fragment key={group}>
              <div className="o-section-nav__group hidden md:block">{group}</div>
              {sections.map((s) => (
                <NavLink key={s.slug} to={s.slug} className="o-section-nav__link whitespace-nowrap text-sm">
                  {s.label}
                </NavLink>
              ))}
            </Fragment>
          ))}
        </nav>

        <div className="flex min-w-0 max-w-3xl grow flex-col gap-6">
          <Outlet />
        </div>
      </div>
    </div>
  );
}

/**
 * RequireAccess guards a section reached by URL rather than by the nav — the nav
 * already hides what you can't use, but a bookmark or a pasted link shouldn't render
 * an admin panel that then fails every request with a 403.
 */
export function RequireAccess({ section, children }: { section: string; children: React.ReactNode }) {
  const me = useQuery({ queryKey: ["me"], queryFn: () => api.me() });
  const meta = SETTINGS_SECTIONS.find((s) => s.slug === section);

  if (me.isLoading || !meta) return null;
  if (canAccess(meta, me.data?.role)) return <>{children}</>;

  return (
    <section className="o-card flex flex-col gap-1 p-6">
      <h2 className="text-base font-semibold text-primary">{meta.label}</h2>
      <p className="text-sm text-secondary">
        This section needs the {meta.access === "admin" ? "owner or admin" : "maintainer, admin or owner"} role. You're
        signed in as {me.data?.role ?? "unknown"}.
      </p>
    </section>
  );
}
