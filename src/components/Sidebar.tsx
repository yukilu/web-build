import {
  ArrowUpRight,
  LogOut,
  Package,
  Plus,
  Users,
} from "lucide-react";
import type { ProjectSummary, SessionUser } from "../../shared/types";
import { pathTail } from "../lib/format";

const projectAccents = [
  "from-sky-500 to-sky-700",
  "from-emerald-500 to-emerald-700",
  "from-violet-500 to-violet-700",
  "from-rose-500 to-rose-700",
  "from-cyan-500 to-cyan-700",
  "from-fuchsia-500 to-fuchsia-700",
  "from-indigo-500 to-indigo-700",
  "from-teal-500 to-teal-700",
];

type SidebarProps = {
  projects: ProjectSummary[];
  selectedId: string | null;
  runningProjectId: string | null;
  busy: boolean;
  user: SessionUser;
  accountsActive: boolean;
  onCreate: () => void;
  onSelect: (project: ProjectSummary) => void;
  onOpenAccounts: () => void;
  onLogout: () => void;
};

const accountActionClass =
  "grid size-8 shrink-0 place-items-center rounded-lg text-slate-400 transition hover:bg-white/10 hover:text-white";

export function Sidebar({
  projects,
  selectedId,
  runningProjectId,
  busy,
  user,
  accountsActive,
  onCreate,
  onSelect,
  onOpenAccounts,
  onLogout,
}: SidebarProps) {
  return (
    <aside className="relative flex flex-col overflow-hidden border-b border-white/10 bg-slate-950 px-4 py-4 text-slate-300 lg:sticky lg:top-0 lg:h-screen lg:w-[264px] lg:border-b-0 lg:border-r lg:border-white/5 lg:px-5 lg:py-6">
      <div
        className="pointer-events-none absolute -top-24 -left-24 size-72 rounded-full bg-orange-500/12 blur-3xl"
        aria-hidden="true"
      />

      <div className="relative flex items-center gap-3">
        <span
          className="grid size-10 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-orange-400 to-orange-600 text-white shadow-lg shadow-orange-950/50 ring-1 ring-white/20"
          aria-hidden="true"
        >
          <Package size={22} strokeWidth={1.8} />
        </span>
        <span className="flex min-w-0 flex-col">
          <strong className="font-script mb-0.5 text-[26px] leading-none font-normal text-white">
            Packforge
          </strong>
          <span className="text-sm tracking-[0.12em] text-slate-500">
            LOCAL PACKAGER
          </span>
        </span>
      </div>

      <button
        type="button"
        onClick={onCreate}
        disabled={busy}
        className="group relative mt-5 flex h-11 w-full items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.045] px-3 text-sm font-medium text-slate-200 transition hover:border-orange-400/30 hover:bg-white/[0.08] hover:text-white disabled:opacity-40"
      >
        <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-orange-500 text-white shadow-sm transition group-hover:bg-orange-400">
          <Plus size={16} strokeWidth={2.4} />
        </span>
        <span className="flex-1 text-left">新建项目</span>
        <ArrowUpRight
          size={15}
          strokeWidth={2}
          className="text-slate-500 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-orange-300"
        />
      </button>

      <nav
        className="no-scrollbar relative mt-5 flex gap-2 overflow-x-auto pb-1 lg:min-h-0 lg:flex-1 lg:flex-col lg:gap-1.5 lg:overflow-y-auto lg:pb-0"
        aria-label="项目列表"
      >
        {projects.length === 0 ? (
          <div className="flex w-full min-w-[220px] flex-col gap-1 rounded-2xl border border-dashed border-white/10 px-4 py-5 text-sm text-slate-500 lg:min-w-0">
            <p className="font-medium text-slate-300">还没有项目</p>
            <span>从一个打包目标开始。</span>
          </div>
        ) : (
          projects.map((project, index) => {
            const active = selectedId === project.id;
            const isRunning =
              project.id === runningProjectId ||
              project.lastRun?.status === "running";
            const avatarAccent =
              projectAccents[index % projectAccents.length];
            return (
              <button
                key={project.id}
                type="button"
                onClick={() => onSelect(project)}
                title={project.projectDir}
                disabled={busy}
                className={`group flex min-w-[218px] shrink-0 items-center gap-3 rounded-2xl border px-3 py-2.5 text-left transition lg:min-w-0 lg:w-full ${
                  active
                    ? "border-orange-400/40 bg-orange-500/10 text-white shadow-lg shadow-orange-950/20"
                    : "border-transparent bg-slate-900 text-slate-300 hover:border-white/10 hover:bg-slate-800"
                } disabled:opacity-50`}
              >
                <span
                  className={`relative grid size-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-sm font-semibold text-white ${avatarAccent} ${
                    active
                      ? "ring-2 ring-white/80 shadow-lg shadow-slate-950/30"
                      : "ring-1 ring-white/15"
                  }`}
                >
                  {project.name.slice(0, 1).toUpperCase()}
                  {isRunning && (
                    <span
                      className="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full bg-emerald-400 ring-2 ring-slate-950"
                      aria-hidden="true"
                    />
                  )}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-sm font-semibold text-slate-100">
                    {project.name}
                  </span>
                  <span className="truncate font-mono text-sm text-slate-500">
                    {pathTail(project.projectDir)}
                  </span>
                </span>
              </button>
            );
          })
        )}
      </nav>

      <div className="relative mt-4 border-t border-white/10 pt-3 lg:mt-auto">
        <div className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.06] px-2.5 py-2">
          <span
            className="grid size-8 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-slate-600 to-slate-800 text-sm font-semibold text-white ring-1 ring-white/15"
            aria-hidden="true"
          >
            {user.username.slice(0, 1).toUpperCase()}
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-sm font-medium text-slate-200">
              {user.username}
            </span>
            <span className="text-sm text-slate-500">
              {user.isAdmin ? "超级管理员" : "普通账号"}
            </span>
          </span>
          {user.isAdmin && (
            <button
              type="button"
              onClick={onOpenAccounts}
              className={`${accountActionClass} ${
                accountsActive ? "bg-orange-500/15 text-orange-300" : ""
              }`}
              aria-label="账号管理"
              title="账号管理"
            >
              <Users size={15} strokeWidth={1.9} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={onLogout}
            className={accountActionClass}
            aria-label="退出登录"
            title="退出登录"
          >
            <LogOut size={15} strokeWidth={1.9} aria-hidden="true" />
          </button>
        </div>
      </div>
    </aside>
  );
}
