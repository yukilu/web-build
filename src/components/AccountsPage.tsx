import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  Ban,
  CircleCheck,
  KeyRound,
  LoaderCircle,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  TriangleAlert,
  UserRound,
  Users,
  X,
} from "lucide-react";
import type { AccountUser, SessionUser } from "../../shared/types";
import { api } from "../api";
import type { ToastTone } from "./Toast";

type DialogState =
  | { mode: "create" }
  | { mode: "edit"; user: AccountUser }
  | { mode: "password"; user: AccountUser }
  | null;

type AccountsPageProps = {
  currentUser: SessionUser;
  onBack: () => void;
  notify: (tone: ToastTone, message: string) => void;
};

const inputClass =
  "h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-sm text-slate-800 transition focus:border-orange-400 focus:bg-white focus:outline-none focus:ring-4 focus:ring-orange-500/10 disabled:opacity-60";
const rowActionClass =
  "inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-600 transition hover:bg-slate-50 disabled:opacity-40";
const secondaryButtonClass =
  "inline-flex h-10 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-45";
const primaryButtonClass =
  "inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-orange-600 px-4 text-sm font-semibold text-white shadow-sm shadow-orange-600/20 transition hover:bg-orange-500 disabled:opacity-45 disabled:shadow-none";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "操作失败，请重试";
}

const avatarAccents = [
  "from-sky-500 to-sky-700",
  "from-emerald-500 to-emerald-700",
  "from-violet-500 to-violet-700",
  "from-rose-500 to-rose-700",
  "from-cyan-500 to-cyan-700",
  "from-fuchsia-500 to-fuchsia-700",
];

export function AccountsPage({ currentUser, onBack, notify }: AccountsPageProps) {
  const [users, setUsers] = useState<AccountUser[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [deleting, setDeleting] = useState<AccountUser | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      setUsers(await api.listUsers());
    } catch (error) {
      notify("error", errorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const toggleEnabled = async (user: AccountUser) => {
    try {
      await api.updateUser(user.id, user.username, !user.enabled);
      notify("success", user.enabled ? "账号已禁用" : "账号已启用");
      await loadUsers();
    } catch (error) {
      notify("error", errorMessage(error));
    }
  };

  const handleDeleted = async () => {
    if (!deleting) {
      return;
    }
    const target = deleting;
    try {
      await api.deleteUser(target.id);
      setDeleting(null);
      notify("success", "账号已删除");
      await loadUsers();
    } catch (error) {
      notify("error", errorMessage(error));
    }
  };

  return (
    <section className="flex min-h-0 flex-1 flex-col animate-fade-in">
      <header className="mb-3 flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200/80 bg-white/75 p-2 shadow-sm backdrop-blur">
        <button
          type="button"
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white/80 px-3 text-sm font-medium text-slate-600 shadow-sm transition hover:bg-white hover:text-slate-900"
          onClick={onBack}
        >
          <ArrowLeft size={15} strokeWidth={2} />
          返回工作台
        </button>
        <div className="mx-1 flex min-w-0 flex-1 items-center gap-2.5 px-1">
          <span
            className="grid size-9 shrink-0 place-items-center rounded-xl bg-orange-100 text-orange-600 ring-1 ring-orange-200/60"
            aria-hidden="true"
          >
            <Users size={17} strokeWidth={1.9} />
          </span>
          <div className="min-w-0">
            <h1 className="text-base leading-tight font-semibold tracking-tight text-slate-950">
              账号管理
            </h1>
            <p className="text-sm text-slate-500">
              {users ? `共 ${users.length} 个账号` : "正在读取账号…"}
            </p>
          </div>
        </div>
        <button
          type="button"
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-orange-600 px-3 text-sm font-semibold text-white shadow-sm shadow-orange-600/20 transition hover:bg-orange-500"
          onClick={() => setDialog({ mode: "create" })}
        >
          <Plus size={15} strokeWidth={2.4} />
          新增账号
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto rounded-3xl border border-slate-200/80 bg-white/85 p-2 shadow-sm sm:p-3">
        {users === null && loading ? (
          <div className="flex min-h-[260px] flex-col items-center justify-center gap-2 text-sm text-slate-500">
            <LoaderCircle className="animate-spin" size={20} />
            <span>正在读取账号…</span>
          </div>
        ) : users && users.length > 0 ? (
          <div className="divide-y divide-slate-100">
            {users.map((user, index) => (
              <div
                key={user.id}
                className="flex flex-wrap items-center gap-3 px-1.5 py-3 sm:flex-nowrap sm:px-2.5"
              >
                <span
                  className={`grid size-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-sm font-semibold text-white ring-1 ring-white/20 ${
                    avatarAccents[index % avatarAccents.length]
                  }`}
                  aria-hidden="true"
                >
                  {user.username.slice(0, 1).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-sm font-semibold text-slate-800">
                      {user.username}
                    </span>
                    {user.isAdmin && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-orange-50 px-1.5 py-0.5 text-xs font-medium text-orange-600 ring-1 ring-orange-200/70">
                        <ShieldCheck size={11} strokeWidth={2.2} />
                        超管
                      </span>
                    )}
                    {!user.enabled && (
                      <span className="inline-flex items-center rounded-md bg-rose-50 px-1.5 py-0.5 text-xs font-medium text-rose-600 ring-1 ring-rose-200/70">
                        已禁用
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-sm text-slate-400">
                    创建于 {user.createdAt.slice(0, 10)}
                  </span>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-1">
                  <button
                    type="button"
                    className={rowActionClass}
                    onClick={() => setDialog({ mode: "password", user })}
                  >
                    <KeyRound size={14} strokeWidth={1.9} />
                    重置密码
                  </button>
                  {!user.isAdmin && (
                    <>
                      <button
                        type="button"
                        className={rowActionClass}
                        onClick={() => setDialog({ mode: "edit", user })}
                      >
                        <Pencil size={14} strokeWidth={1.9} />
                        编辑
                      </button>
                      <button
                        type="button"
                        className={rowActionClass}
                        onClick={() => void toggleEnabled(user)}
                      >
                        {user.enabled ? (
                          <Ban size={14} strokeWidth={1.9} />
                        ) : (
                          <CircleCheck size={14} strokeWidth={1.9} />
                        )}
                        {user.enabled ? "禁用" : "启用"}
                      </button>
                      <button
                        type="button"
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-2.5 text-sm text-rose-600 transition hover:bg-rose-50"
                        onClick={() => setDeleting(user)}
                      >
                        <Trash2 size={14} strokeWidth={1.9} />
                        删除
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex min-h-[260px] flex-col items-center justify-center gap-2 text-sm text-slate-500">
            <UserRound size={22} strokeWidth={1.6} className="text-slate-400" />
            <p>还没有其他账号，点击右上角「新增账号」创建。</p>
          </div>
        )}
      </div>

      {dialog && (
        <UserFormDialog
          state={dialog}
          currentUser={currentUser}
          onClose={() => setDialog(null)}
          onSaved={async (message) => {
            setDialog(null);
            notify("success", message);
            await loadUsers();
          }}
        />
      )}

      {deleting && (
        <DeleteDialog
          user={deleting}
          onCancel={() => setDeleting(null)}
          onConfirm={() => void handleDeleted()}
        />
      )}
    </section>
  );
}

function UserFormDialog({
  state,
  currentUser,
  onClose,
  onSaved,
}: {
  state: NonNullable<DialogState>;
  currentUser: SessionUser;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const title =
    state.mode === "create"
      ? "新增账号"
      : state.mode === "edit"
        ? "编辑账号"
        : "重置密码";
  const isSelf = state.mode !== "create" && state.user.id === currentUser.id;
  const [username, setUsername] = useState(
    state.mode === "create" ? "" : state.user.username,
  );
  const [password, setPassword] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [enabled, setEnabled] = useState(
    state.mode === "edit" ? state.user.enabled : true,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) {
        onClose();
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [busy, onClose]);

  const usernameReady =
    state.mode === "password" || username.trim().length > 0;
  const passwordReady =
    state.mode === "edit" ? true : password.length >= 6;
  const selfReady = !isSelf || currentPassword.length > 0;
  const canSubmit =
    usernameReady && passwordReady && selfReady && !busy;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (state.mode === "create") {
        await api.createUser(username.trim(), password);
        await onSaved("账号已创建");
      } else if (state.mode === "edit") {
        await api.updateUser(state.user.id, username.trim(), enabled);
        await onSaved("账号已更新");
      } else {
        await api.resetUserPassword(
          state.user.id,
          password,
          isSelf ? currentPassword : undefined,
        );
        await onSaved("密码已重置");
      }
    } catch (submitError) {
      setError(errorMessage(submitError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onClose();
        }
      }}
    >
      <form
        className="w-full max-w-md rounded-3xl border border-white/70 bg-white p-6 shadow-2xl shadow-slate-950/20 animate-modal-in"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onSubmit={handleSubmit}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span
              className="grid size-10 shrink-0 place-items-center rounded-2xl bg-orange-50 text-orange-600 ring-1 ring-orange-100 ring-inset"
              aria-hidden="true"
            >
              {state.mode === "password" ? (
                <KeyRound size={19} strokeWidth={1.8} />
              ) : (
                <UserRound size={19} strokeWidth={1.8} />
              )}
            </span>
            <h2 className="truncate text-xl font-semibold tracking-tight text-slate-950">
              {title}
            </h2>
          </div>
          <button
            type="button"
            className="grid size-8 shrink-0 place-items-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40"
            onClick={onClose}
            disabled={busy}
            aria-label="关闭"
          >
            <X size={17} strokeWidth={2} />
          </button>
        </div>

        <div className="mt-5 space-y-3">
          {state.mode !== "password" && (
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-slate-600">
                用户名
              </span>
              <input
                autoFocus
                value={username}
                onChange={(event) => {
                  setUsername(event.target.value);
                  setError(null);
                }}
                maxLength={32}
                spellCheck={false}
                autoComplete="off"
                disabled={busy}
                className={inputClass}
              />
            </label>
          )}

          {state.mode === "edit" ? (
            <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-3 text-sm text-slate-600">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(event) => setEnabled(event.target.checked)}
                disabled={busy}
                className="size-4 rounded border-slate-300 accent-orange-600"
              />
              启用该账号（取消勾选后无法登录）
            </label>
          ) : (
            <>
              {isSelf && (
                <label className="block">
                  <span className="mb-1.5 block text-sm font-medium text-slate-600">
                    原密码
                  </span>
                  <input
                    type="password"
                    autoFocus
                    value={currentPassword}
                    onChange={(event) => {
                      setCurrentPassword(event.target.value);
                      setError(null);
                    }}
                    maxLength={100}
                    autoComplete="current-password"
                    disabled={busy}
                    className={inputClass}
                  />
                </label>
              )}
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-slate-600">
                  新密码
                </span>
                <input
                  type="password"
                  autoFocus={!isSelf}
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    setError(null);
                  }}
                  maxLength={100}
                  autoComplete="new-password"
                  disabled={busy}
                  placeholder={
                    state.mode === "password"
                      ? `为「${state.user.username}」设置新密码`
                      : "至少 6 个字符"
                  }
                  className={inputClass}
                />
              </label>
            </>
          )}

          {error && (
            <div
              className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm leading-5 text-rose-700"
              role="alert"
            >
              {error}
            </div>
          )}
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            className={secondaryButtonClass}
            onClick={onClose}
            disabled={busy}
          >
            取消
          </button>
          <button
            type="submit"
            className={primaryButtonClass}
            disabled={!canSubmit}
          >
            {busy && <LoaderCircle className="animate-spin" size={15} />}
            {state.mode === "password" ? "重置密码" : "保存"}
          </button>
        </div>
      </form>
    </div>
  );
}

function DeleteDialog({
  user,
  onCancel,
  onConfirm,
}: {
  user: AccountUser;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) {
        onCancel();
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [busy, onCancel]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onCancel();
        }
      }}
    >
      <div
        className="w-full max-w-md rounded-3xl border border-white/70 bg-white p-6 shadow-2xl shadow-slate-950/20 animate-modal-in"
        role="alertdialog"
        aria-modal="true"
        aria-label="删除账号"
      >
        <div className="flex items-start gap-3">
          <span
            className="grid size-11 shrink-0 place-items-center rounded-2xl bg-rose-50 text-rose-600 ring-1 ring-rose-100 ring-inset"
            aria-hidden="true"
          >
            <TriangleAlert size={20} strokeWidth={1.8} />
          </span>
          <div className="min-w-0">
            <h2 className="text-xl font-semibold tracking-tight text-slate-950">
              删除账号？
            </h2>
            <p className="mt-1 text-sm leading-6 text-slate-500">
              「{user.username}」将无法再登录，操作不可撤销。
            </p>
          </div>
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            className={secondaryButtonClass}
            onClick={onCancel}
            disabled={busy}
          >
            取消
          </button>
          <button
            type="button"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-rose-500 disabled:opacity-45"
            onClick={() => {
              setBusy(true);
              onConfirm();
            }}
            disabled={busy}
          >
            {busy && <LoaderCircle className="animate-spin" size={15} />}
            删除账号
          </button>
        </div>
      </div>
    </div>
  );
}
