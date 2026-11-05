import { useState, type FormEvent } from "react";
import { LoaderCircle, LogIn, Package } from "lucide-react";
import type { SessionUser } from "../../shared/types";
import { api } from "../api";

type LoginPageProps = {
  onSuccess: (user: SessionUser) => void;
};

const inputClass =
  "h-11 w-full rounded-xl border border-white/15 bg-slate-950/70 px-3 text-sm text-white transition focus:border-orange-400/70 focus:bg-slate-950 focus:outline-none focus:ring-4 focus:ring-orange-500/15 disabled:opacity-50";

export function LoginPage({ onSuccess }: LoginPageProps) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !username.trim() || !password) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await api.login(username.trim(), password);
      onSuccess(result.user);
    } catch (loginError) {
      setError(
        loginError instanceof Error ? loginError.message : "登录失败，请重试",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-slate-950 p-4">
      <div
        className="pointer-events-none absolute -top-32 -left-32 size-96 rounded-full bg-orange-500/10 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -right-24 -bottom-24 size-80 rounded-full bg-sky-500/10 blur-3xl"
        aria-hidden="true"
      />

      <div className="relative w-full max-w-sm rounded-3xl border border-white/10 bg-slate-800 p-8 shadow-2xl shadow-slate-950/80 ring-1 ring-white/10 animate-modal-in">
        <div className="flex items-center gap-3">
          <span
            className="grid size-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-orange-400 to-orange-600 text-white shadow-lg shadow-orange-950/50 ring-1 ring-white/20"
            aria-hidden="true"
          >
            <Package size={23} strokeWidth={1.8} />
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

        <h1 className="mt-7 text-xl font-semibold tracking-tight text-white">
          登录账号
        </h1>
        <p className="mt-1 text-sm leading-6 text-slate-400">
          登录后才能进入工作台打包与上传。
        </p>

        <form className="mt-6 space-y-3" onSubmit={handleSubmit}>
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-slate-300">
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
              autoComplete="username"
              disabled={busy}
              className={inputClass}
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-slate-300">
              密码
            </span>
            <input
              type="password"
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                setError(null);
              }}
              maxLength={100}
              autoComplete="current-password"
              disabled={busy}
              className={inputClass}
            />
          </label>

          {error && (
            <div
              className="rounded-xl border border-rose-400/20 bg-rose-500/10 px-3 py-2 text-sm leading-5 text-rose-200"
              role="alert"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            className="mt-2 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-orange-600 text-sm font-semibold text-white shadow-lg shadow-orange-950/40 transition hover:bg-orange-500 disabled:opacity-50"
            disabled={busy || !username.trim() || !password}
          >
            {busy ? (
              <LoaderCircle className="animate-spin" size={16} />
            ) : (
              <LogIn size={16} strokeWidth={2} />
            )}
            {busy ? "正在登录…" : "登录"}
          </button>
        </form>
      </div>
    </div>
  );
}
