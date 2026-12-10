import { useEffect, useId, useRef, useState } from "react";
import { LoaderCircle, Play, X } from "lucide-react";
import {
  normalizeReleaseName,
  validateReleaseSuffix,
} from "../lib/projectForm";

type RunDialogProps = {
  open: boolean;
  initialSuffix: string;
  busy: boolean;
  uploadReady: boolean;
  transferAvailable: boolean;
  transferReason: string;
  defaults: { upload: boolean; transfer: boolean; note: string } | null;
  onCancel: () => void;
  onConfirm: (
    suffix: string,
    uploadAfter: boolean,
    transferAfter: boolean,
    note: string,
  ) => void;
};

const fieldClass =
  "h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-sm text-slate-800 transition focus:border-orange-400 focus:bg-white focus:outline-none focus:ring-4 focus:ring-orange-500/10 disabled:opacity-60";
const labelClass = "flex flex-col gap-1.5 text-sm font-medium text-slate-700";
const hintClass = "text-sm font-normal text-slate-400";

export function RunDialog({
  open,
  initialSuffix,
  busy,
  uploadReady,
  transferAvailable,
  transferReason,
  defaults,
  onCancel,
  onConfirm,
}: RunDialogProps) {
  const titleId = useId();
  const suffixRef = useRef<HTMLInputElement>(null);
  const [suffix, setSuffix] = useState(initialSuffix);
  const [note, setNote] = useState("");
  const [uploadAfter, setUploadAfter] = useState(false);
  const [transferAfter, setTransferAfter] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }
    setSuffix(initialSuffix);
    if (defaults) {
      setNote(defaults.note);
      setUploadAfter(defaults.upload && uploadReady);
      setTransferAfter(defaults.transfer && transferAvailable);
    } else {
      setNote("");
      setUploadAfter(uploadReady);
      setTransferAfter(false);
    }
    const timer = window.setTimeout(() => suffixRef.current?.focus(), 40);
    return () => window.clearTimeout(timer);
  }, [open, initialSuffix, uploadReady, transferAvailable, defaults]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) {
        onCancel();
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [open, busy, onCancel]);

  if (!open) {
    return null;
  }

  const cleanSuffix = normalizeReleaseName(suffix);
  const suffixError = cleanSuffix ? validateReleaseSuffix(suffix) : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onCancel();
        }
      }}
    >
      <form
        className="w-full max-w-md rounded-3xl border border-white/70 bg-white p-6 shadow-2xl shadow-slate-950/20 animate-modal-in"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy && !suffixError) {
            onConfirm(
              cleanSuffix,
              uploadAfter && uploadReady,
              transferAfter && transferAvailable,
              note.trim(),
            );
          }
        }}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span
              className="grid size-10 shrink-0 place-items-center rounded-2xl bg-orange-50 text-orange-600 ring-1 ring-orange-100 ring-inset"
              aria-hidden="true"
            >
              <Play size={18} fill="currentColor" strokeWidth={2} />
            </span>
            <h2
              id={titleId}
              className="truncate text-xl font-semibold tracking-tight text-slate-950"
            >
              开始打包
            </h2>
          </div>
          <button
            type="button"
            className="grid size-8 shrink-0 place-items-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40"
            onClick={onCancel}
            disabled={busy}
            aria-label="关闭"
          >
            <X size={17} strokeWidth={2} />
          </button>
        </div>

        <div className="mt-5 flex flex-col gap-3.5">
          <label
            className={`flex items-center gap-2 text-sm ${
              uploadReady ? "text-slate-600" : "text-slate-400"
            }`}
          >
            <input
              type="checkbox"
              checked={uploadAfter && uploadReady}
              onChange={(event) => setUploadAfter(event.target.checked)}
              disabled={busy || !uploadReady}
              className="size-4 shrink-0 rounded border-slate-300 accent-orange-600"
            />
            上传七牛云
            {!uploadReady && (
              <span className={hintClass}>请先在七牛云设置中完成配置</span>
            )}
          </label>

          <label
            className={`flex items-center gap-2 text-sm ${
              transferAvailable ? "text-slate-600" : "text-slate-400"
            }`}
          >
            <input
              type="checkbox"
              checked={transferAfter && transferAvailable}
              onChange={(event) => setTransferAfter(event.target.checked)}
              disabled={busy || !transferAvailable}
              className="size-4 shrink-0 rounded border-slate-300 accent-orange-600"
            />
            上传文件中转
          </label>
          {!transferAvailable && transferReason && (
            <p className="-mt-2 text-[12px] leading-4 break-all text-rose-600">
              {transferReason}
            </p>
          )}

          <label className={labelClass}>
            <span>
              后缀 <span className={hintClass}>选填 · 拼在 ZIP 文件名里</span>
            </span>
            <input
              ref={suffixRef}
              value={suffix}
              onChange={(event) => setSuffix(event.target.value)}
              placeholder="例如 zhoushan_261105"
              maxLength={120}
              spellCheck={false}
              autoComplete="off"
              disabled={busy}
              className={`${fieldClass} font-mono`}
            />
          </label>
          {suffixError && (
            <p className="-mt-2 text-sm text-rose-600">{suffixError}</p>
          )}

          <label className={labelClass}>
            <span>
              备注 <span className={hintClass}>选填 · 显示在运行记录里</span>
            </span>
            <input
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="例如 修复登录页样式"
              maxLength={120}
              disabled={busy}
              className={fieldClass}
            />
          </label>
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            className="inline-flex h-10 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-45"
            onClick={onCancel}
            disabled={busy}
          >
            取消
          </button>
          <button
            type="submit"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-orange-600 px-4 text-sm font-semibold text-white shadow-sm shadow-orange-600/20 transition hover:bg-orange-500 disabled:opacity-45 disabled:shadow-none"
            disabled={busy || Boolean(suffixError)}
          >
            {busy ? (
              <LoaderCircle className="animate-spin" size={15} />
            ) : (
              <Play size={15} fill="currentColor" strokeWidth={2} />
            )}
            {busy ? "启动中" : "开始打包"}
          </button>
        </div>
      </form>
    </div>
  );
}
