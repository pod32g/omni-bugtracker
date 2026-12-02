import { useEffect, useRef, useState, type ReactNode } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, GatewayRecheckError, session, type Project, type User } from "../lib/api";
import { ProjectProvider, useProject } from "../lib/project";
import { isTypingTarget, useChord, useShortcut } from "../lib/shortcuts";
import { Avatar } from "./Badges";
import { ConfirmHost } from "./confirm";
import { Dialog, Notice, ThemeSwitcher } from "./omni";
import { SearchPalette } from "./SearchPalette";
import {
  IconBoard,
  IconChevronDown,
  IconDashboard,
  IconFlag,
  IconGear,
  IconInbox,
  IconLogout,
  IconMark,
  IconPlus,
  IconSearch,
  IconTag,
  IconTarget,
} from "./icons";

const CAN_MANAGE = new Set(["owner", "admin", "maintainer"]);

export function Layout() {
  const me = useQuery({ queryKey: ["me"], queryFn: () => api.me(), retry: false });
  const [searchOpen, setSearchOpen] = useState(false);
  // Under 900 px the sidebar folds behind a "Sections" button (Omni UI's o-shell__fold):
  // at phone widths a 232px rail leaves no room for the thing you came to read.
  const [navOpen, setNavOpen] = useState(false);
  const location = useLocation();

  const [helpOpen, setHelpOpen] = useState(false);
  const navigate = useNavigate();

  // Navigating is the end of the reason the sections were unfolded.
  useEffect(() => setNavOpen(false), [location.pathname]);

  // g-then-key jumps between the main views, the way every keyboard-driven tracker does.
  useChord("g", { i: "/issues", b: "/board", d: "/", m: "/milestones", r: "/releases", s: "/settings", n: "/inbox", w: "/my", p: "/reports" }, navigate);

  useShortcut((e) => {
    if (e.key === "?") {
      e.preventDefault();
      setHelpOpen((o) => !o);
    } else if (e.key === "Escape") {
      setHelpOpen(false);
    } else if (e.key === "c") {
      // The composer lives in the issue list; ?new=1 is how it opens, which also makes
      // "file an issue" a linkable action rather than a keystroke-only one.
      e.preventDefault();
      navigate("/issues?new=1");
    }
  });

  // Global search shortcuts: ⌘K / Ctrl-K anywhere, "/" outside form fields.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(true);
      } else if (e.key === "/") {
        // The issues list binds "/" to its own filter box — don't fight it there.
        if (window.location.pathname === "/issues") return;
        if (!isTypingTarget(e.target)) {
          e.preventDefault();
          setSearchOpen(true);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (me.isLoading) return <Centered>Loading…</Centered>;

  const unauthenticated = me.isError && isUnauthorized(me.error);
  if (unauthenticated) return <SignIn />;
  if (me.isError) return <Centered>API error: {(me.error as Error).message}</Centered>;

  return (
    <ProjectProvider>
      <a className="o-skip" href="#content">
        Skip to content
      </a>
      {/* Omni UI's sidebar shell. At 900 px and wider it is a fixed viewport: the
          sidebar stays put and only <main> scrolls. Under 900 px the bundle stacks it,
          the sidebar folds, and the page scrolls as a whole. */}
      <div className="o-shell o-shell--sidebar min-[900px]:h-screen min-[900px]:min-h-0 min-[900px]:overflow-hidden">
        <Sidebar
          me={me.data}
          onSearch={() => setSearchOpen(true)}
          searchOpen={searchOpen}
          open={navOpen}
          onToggle={() => setNavOpen((o) => !o)}
          onClose={() => setNavOpen(false)}
        />
        {/* relative: .o-visually-hidden is position:absolute, and in a non-positioned
            scroller it escapes and grows the page (Omni UI gap, seen in logging). */}
        <main id="content" tabIndex={-1} className="o-shell__main relative min-w-0 flex-1 p-0 min-[900px]:overflow-auto">
          <Outlet />
        </main>
      </div>
      <SearchPalette open={searchOpen} onClose={() => setSearchOpen(false)} />
      <ShortcutHelp open={helpOpen} onClose={() => setHelpOpen(false)} />
      <ConfirmHost />
    </ProjectProvider>
  );
}

// A GatewayRecheckError is a 401 from Omni Access wanting a page load, not the tracker
// session ending: never treat it as signed out (it would tear down unsaved input).
const isUnauthorized = (e: unknown) =>
  e instanceof ApiError && e.status === 401 && !(e instanceof GatewayRecheckError);

/**
 * useUnread polls the inbox count. Polling rather than SSE for now: 30s is well inside
 * the latency anybody expects from a notification badge, and it needs no connection to
 * keep alive through a deploy.
 *
 * Polling stops when the session is gone, which it did not used to. `me` is only fetched
 * once, so a tab left open past expiry keeps its cached user, keeps rendering the shell,
 * and keeps this hook mounted — it polled every 30s forever, and because each 401 also
 * triggers a token refresh that 401s in turn, one abandoned tab was ~5,700 failed
 * requests a day. A 401 here has already survived that refresh attempt, so it means the
 * session really is dead: stop asking, and re-check `me` so the app shows the sign-in
 * screen instead of a live-looking shell with a badge that can never update.
 */
function useUnread() {
  const qc = useQueryClient();
  const inbox = useQuery({
    queryKey: ["notifications", "badge"],
    queryFn: () => api.notifications(true, 1),
    refetchInterval: (q) => (isUnauthorized(q.state.error) ? false : 30_000),
    retry: false,
  });
  useEffect(() => {
    if (isUnauthorized(inbox.error)) qc.invalidateQueries({ queryKey: ["me"] });
  }, [inbox.error, qc]);
  return inbox.data?.unread ?? 0;
}

function Sidebar({
  me,
  onSearch,
  searchOpen,
  open,
  onToggle,
  onClose,
}: {
  me?: User;
  onSearch: () => void;
  searchOpen: boolean;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
}) {
  const sectionsRef = useRef<HTMLButtonElement>(null);
  const foldRef = useRef<HTMLDivElement>(null);
  // Escape inside the unfolded sections folds them again and returns to the button.
  useEffect(() => {
    const fold = foldRef.current;
    if (!fold || !open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      onClose();
      sectionsRef.current?.focus();
    };
    fold.addEventListener("keydown", onKey);
    return () => fold.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  const { projects, projectKey, current, setProjectKey } = useProject();
  const unread = useUnread();
  const canManage = CAN_MANAGE.has(me?.role ?? "");
  // Shares the ["dashboard"] cache with the Dashboard page — the open count is free here.
  const overview = useQuery({
    queryKey: ["dashboard", projectKey],
    queryFn: () => api.dashboard(projectKey),
    enabled: !!projectKey,
    retry: false,
  });
  const openCount = overview.data?.open_issues;

  return (
    // data-o-folded, data-o-open and the Sections button are Omni UI 0.5.0's folding
    // sidebar; React owns the state (omni-ui.js wires the fold only for server-rendered
    // markup, and here navigating must fold it again).
    <aside data-o-folded="" className="o-shell__side min-[900px]:relative min-[900px]:h-full min-[900px]:overflow-y-auto">
      <NavLink to="/" className="o-shell__brand" aria-label="Omni BugTracker, dashboard">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-control bg-accent text-on-accent" aria-hidden="true">
          <IconMark size={18} />
        </span>
        <span>
          <span className="o-shell__brand-name">Omni BugTracker</span>
          <span className="o-shell__brand-addr">omni/bugtracker</span>
        </span>
      </NavLink>

      {/* Inbox and Search stay one tap away while the sections are folded. */}
      <div className="ml-auto flex items-center gap-1 min-[900px]:hidden">
        <NavLink
          to="/inbox"
          aria-label={unread > 0 ? `Inbox, ${unread} unread` : "Inbox"}
          className="o-btn o-btn--quiet o-btn--icon text-secondary"
        >
          <IconInbox size={18} />
          {unread > 0 && (
            <span className="absolute right-0.5 top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 font-mono text-[11px] font-semibold leading-none text-on-accent">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </NavLink>
        <button
          onClick={onSearch}
          aria-label="Search"
          aria-haspopup="dialog"
          aria-expanded={searchOpen}
          className="o-btn o-btn--quiet o-btn--icon text-secondary"
        >
          <IconSearch size={18} />
        </button>
      </div>
      <button
        ref={sectionsRef}
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls="shell-fold"
        className="o-btn o-btn--secondary o-btn--compact o-shell__sections ml-2"
      >
        Sections
      </button>

      <div
        ref={foldRef}
        id="shell-fold"
        className="o-shell__fold"
        data-o-open={open ? "" : undefined}
      >
        {/* The omni/ switcher's no-JS baseline: a link to the Omni-Link directory. Not the
            palette, which would bind ⌘K over the tracker's own search. */}
        <a className="o-switcher" href="http://omni/" aria-label="Switch product. Current: omni/bugtracker">
          <span className="o-switcher__prefix">omni/</span>
          <span className="o-switcher__label">Go to…</span>
        </a>

        <ProjectSwitcher
          projects={projects}
          current={current}
          projectKey={projectKey}
          onChange={setProjectKey}
          canManage={canManage}
        />

        <button onClick={onSearch} aria-haspopup="dialog" aria-expanded={searchOpen} className="o-switcher mt-2 w-full">
          <IconSearch size={16} />
          <span className="o-switcher__label">Search</span>
          <kbd className="o-kbd">⌘K</kbd>
        </button>

        <nav aria-labelledby="nav-workspace" className="mt-2 flex grow flex-col">
          <div className="o-shell__group" id="nav-workspace">
            Workspace
          </div>
          <ul className="o-shell__nav flex-col">
            {/* Above Dashboard: what is mine comes before how the project is doing. Left as
                its own route rather than replacing "/" — swapping somebody's home page out
                from under them is their call, and it is a one-line change. */}
            <NavItem to="/my" icon={<IconTarget size={17} />} label="My work" />
            <NavItem to="/" end icon={<IconDashboard size={17} />} label="Dashboard" />
            <NavItem
              to="/inbox"
              icon={<IconInbox size={17} />}
              label="Inbox"
              trailing={unread > 0 ? String(unread) : undefined}
              trailingLabel="unread"
            />
            <NavItem
              to="/issues"
              icon={<IconTarget size={17} />}
              label="Issues"
              trailing={openCount != null ? String(openCount) : undefined}
              trailingLabel="open"
            />
            <NavItem to="/board" icon={<IconBoard size={17} />} label="Board" />
            <NavItem to="/reports" icon={<IconDashboard size={17} />} label="Reports" />
            <NavItem to="/iterations" icon={<IconFlag size={17} />} label="Iterations" />
            <NavItem to="/milestones" icon={<IconFlag size={17} />} label="Milestones" />
            <NavItem to="/releases" icon={<IconTag size={17} />} label="Releases" />
            <NavItem to="/settings" icon={<IconGear size={17} />} label="Settings" />
          </ul>
        </nav>

        <ThemeSwitcher className="mt-3 w-full" />

        <div className="o-shell__account mt-2 border-t border-subtle px-1 pt-3">
          <Avatar user={me} size={32} />
          <div className="flex min-w-0 grow flex-col">
            <span className="truncate text-sm font-semibold leading-tight text-primary">
              {me?.display_name || me?.email || "Signed in"}
            </span>
            <span className="text-xs capitalize text-secondary">{me?.role ?? "member"}</span>
          </div>
          <button
            onClick={() => session.logout()}
            title="Sign out"
            aria-label="Sign out"
            className="o-btn o-btn--icon text-secondary"
          >
            <IconLogout size={16} />
          </button>
        </div>
      </div>
    </aside>
  );
}

function NavItem({
  to,
  end,
  icon,
  label,
  trailing,
  trailingLabel,
}: {
  to: string;
  end?: boolean;
  icon: ReactNode;
  label: string;
  trailing?: string;
  /** Read after the count ("18 open"), so the number is not a bare figure to a screen reader. */
  trailingLabel?: string;
}) {
  // NavLink sets aria-current="page" on the active item, which is what o-shell__link styles.
  return (
    <li>
      <NavLink to={to} end={end} className="o-shell__link gap-2.5">
        <span className="grid h-[18px] w-[18px] place-items-center text-secondary" aria-hidden="true">
          {icon}
        </span>
        <span className="grow text-sm">{label}</span>
        {trailing != null && (
          <span className="o-shell__count">
            {trailing}
            {trailingLabel && <span className="o-visually-hidden"> {trailingLabel}</span>}
          </span>
        )}
      </NavLink>
    </li>
  );
}

function ProjectSwitcher({
  projects,
  current,
  projectKey,
  onChange,
  canManage,
}: {
  projects: Project[];
  current?: Project;
  projectKey: string;
  onChange: (key: string) => void;
  canManage: boolean;
}) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label="Switch or create project"
        aria-expanded={open}
        className="o-btn o-btn--secondary min-h-control w-full justify-between"
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <span className="rounded-sm bg-selected px-1.5 py-0.5 font-mono text-xs font-semibold text-accent">
            {current?.key ?? "—"}
          </span>
          <span className="truncate text-sm font-medium text-primary">{current?.name ?? "No project"}</span>
        </span>
        <IconChevronDown size={14} className="text-secondary" />
      </button>

      {open && (
        <>
          <button className="fixed inset-0 z-10 cursor-default" aria-hidden onClick={() => setOpen(false)} />
          {/* Omni UI's row-menu list and items, opened by React state (o-menu's own
              details/summary wiring is for server-rendered menus). Full width of the switcher. */}
          <div className="o-menu__list left-0 right-0 max-h-72 overflow-y-auto">
            {projects.length === 0 && (
              <div className="px-3 py-2 text-xs text-tertiary">No projects yet.</div>
            )}
            {projects.map((p) => (
              <button
                key={p.key}
                onClick={() => {
                  onChange(p.key);
                  setOpen(false);
                }}
                aria-current={p.key === projectKey ? "true" : undefined}
                className={`o-menu__item gap-2.5 ${p.key === projectKey ? "bg-selected" : ""}`}
              >
                <span className="rounded-sm bg-selected px-1.5 py-0.5 font-mono text-[11px] font-semibold text-accent">
                  {p.key}
                </span>
                <span className="truncate text-sm text-primary">{p.name}</span>
              </button>
            ))}
            {canManage && (
              <>
                {projects.length > 0 && <hr className="o-menu__separator" />}
                {current && (
                  <button
                    onClick={() => {
                      setOpen(false);
                      navigate(`/projects/${current.key}/settings`);
                    }}
                    className="o-menu__item"
                  >
                    <IconGear size={14} />
                    Project settings
                  </button>
                )}
                <button
                  onClick={() => {
                    setOpen(false);
                    setCreating(true);
                  }}
                  aria-haspopup="dialog"
                  className="o-menu__item text-accent"
                >
                  <IconPlus size={14} />
                  New project
                </button>
              </>
            )}
          </div>
        </>
      )}

      {creating && (
        <NewProjectDialog
          onClose={() => setCreating(false)}
          onCreated={(project) => {
            // Seed the cache so the context's default-selection effect doesn't bounce
            // the selection back to the first project before the refetch lands.
            qc.setQueryData<{ items: Project[] }>(["projects"], (old) => ({
              items: [...(old?.items ?? []), project],
            }));
            onChange(project.key);
            setCreating(false);
          }}
        />
      )}
    </div>
  );
}

function NewProjectDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (project: Project) => void }) {
  const [key, setKey] = useState("");
  const [name, setName] = useState("");
  const create = useMutation({
    mutationFn: () => api.createProject({ key: key.toUpperCase(), name: name.trim() }),
    onSuccess: (p) => onCreated(p),
  });
  const valid = /^[A-Z][A-Z0-9]{1,9}$/.test(key) && name.trim().length > 0;

  return (
    <Dialog open onClose={onClose} labelledBy="new-project-title" className="o-dialog--sm">
      <form
        method="dialog"
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid && !create.isPending) create.mutate();
        }}
      >
        <h2 id="new-project-title" className="o-dialog__header m-0">
          New project
        </h2>
        <div className="o-field">
          <label className="o-field__label" htmlFor="new-project-key">
            Key
          </label>
          <input
            id="new-project-key"
            autoFocus
            value={key}
            onChange={(e) => setKey(e.target.value.toUpperCase())}
            placeholder="API"
            maxLength={10}
            aria-describedby="new-project-key-help"
            className="o-input font-mono uppercase"
          />
          <span className="o-field__help" id="new-project-key-help">
            2–10 uppercase letters/digits; the issue prefix (e.g. API-1).
          </span>
        </div>
        <div className="o-field">
          <label className="o-field__label" htmlFor="new-project-name">
            Name
          </label>
          <input
            id="new-project-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="API Service"
            className="o-input"
          />
        </div>
        {create.isError && <Notice status="critical">{(create.error as Error).message}</Notice>}
        <div className="o-dialog__footer mt-0">
          <button type="button" onClick={onClose} className="o-btn o-btn--secondary">
            Cancel
          </button>
          <button
            type="submit"
            disabled={!valid || create.isPending}
            aria-busy={create.isPending}
            className="o-btn o-btn--primary"
          >
            {create.isPending ? "Creating…" : "Create project"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

const SHORTCUTS: { keys: string; what: string }[] = [
  { keys: "⌘K", what: "Search issues" },
  { keys: "/", what: "Focus the filter (or search)" },
  { keys: "c", what: "New issue" },
  { keys: "g then w / i / b / d / m / r / s / n", what: "Go to My work, Issues, Board, Dashboard, Milestones, Releases, Settings, iNbox" },
  { keys: "j / k", what: "Move down / up the issue list" },
  { keys: "Enter", what: "Open the focused issue" },
  { keys: "x", what: "Select the focused issue for a bulk action" },
  { keys: "?", what: "This list" },
];

function ShortcutHelp({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} labelledBy="shortcuts-title" className="o-dialog--md">
      <button onClick={onClose} aria-label="Close" className="o-dialog__close o-btn o-btn--quiet o-btn--icon text-secondary">
        ✕
      </button>
      <h2 id="shortcuts-title" className="o-dialog__header">
        Keyboard shortcuts
      </h2>
      {/* The body scrolls when the dialog fills a phone; the list inside keeps its own height. */}
      <div className="o-dialog__body">
        <dl className="o-kv">
          {SHORTCUTS.map((s) => (
            <div key={s.keys}>
              <dt className="font-mono text-xs">{s.keys}</dt>
              {/* Omni UI 0.5.0 gap: under 600 px o-kv rows turn into columns but dd keeps
                its 16em flex-basis, which becomes a 240 px height. */}
            <dd className="text-sm max-[599px]:basis-auto">{s.what}</dd>
            </div>
          ))}
        </dl>
        <p className="o-caption mb-0 mt-4">Shortcuts are off while a text field has focus.</p>
      </div>
    </Dialog>
  );
}

function Centered({ children }: { children: ReactNode }) {
  return <div className="grid min-h-screen place-items-center bg-app text-secondary">{children}</div>;
}

function SignIn() {
  return (
    <main className="o-signin-page">
      <div className="o-signin text-center">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-card bg-accent text-on-accent" aria-hidden="true">
          <IconMark size={30} />
        </span>
        <div>
          <h1 className="o-signin__title">Omni BugTracker</h1>
          <p className="o-signin__subtitle">Sign in with your Omni account to continue.</p>
        </div>
        <button onClick={() => session.login()} className="o-btn o-btn--primary o-btn--block">
          Sign in with Omni-Identity
        </button>
      </div>
    </main>
  );
}
