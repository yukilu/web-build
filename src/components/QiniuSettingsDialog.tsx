import { useEffect, useId, useState } from "react";
import { CloudCog, LoaderCircle, Send, X } from "lucide-react";
import type { QiniuSettings, QiniuSettingsInput } from "../../shared/types";

type QiniuSettingsDialogProps = {
  open: boolean;
  settings: QiniuSettings | null;
  saving: boolean;
  onSave: (input: QiniuSettingsInput) => void;
  onTestNotification: () => Promise<boolean>;
  onClose: () => void;
};

const rowInputClass =
  "h-10 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-800 transition focus:border-orange-400 focus:bg-white focus:outline-none focus:ring-4 focus:ring-orange-500/10 disabled:opacity-60";
const rowLabelClass =
  "w-24 shrink-0 text-sm font-medium text-slate-600";

export function QiniuSettingsDialog({
  open,
  settings,
  saving,
  onSave,
  onTestNotification,
  onClose,
}: QiniuSettingsDialogProps) {
  const titleId = useId();
  const [ak, setAk] = useState("");
  const [sk, setSk] = useState("");
  const [bucket, setBucket] = useState("");
  const [domain, setDomain] = useState("");
  const [prefix, setPrefix] = useState("");
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }
    setAk(settings?.ak ?? "");
    setSk("");
    setBucket(settings?.bucket ?? "");
    setDomain(settings?.domain ?? "");
    setPrefix(settings?.prefix ?? "");
  }, [open, settings]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving) {
        onClose();
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [open, saving, onClose]);

  if (!open) {
    return null;
  }

  const hasStoredSk = settings?.hasSk ?? false;
  const skReady = Boolean(sk.trim()) || hasStoredSk;
  const canSave =
    Boolean(ak.trim() && bucket.trim() && domain.trim()) && skReady;
  const busy = saving || testing;

  const handleTestNotification = async () => {
    if (busy) {
      return;
    }
    setTesting(true);
    try {
      await onTestNotification();
    } finally {
      setTesting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) {
          onClose();
        }
      }}
    >
      <form
        className="w-full max-w-xl rounded-3xl border border-white/70 bg-white p-6 shadow-2xl shadow-slate-950/20 animate-modal-in"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onSubmit={(event) => {
          event.preventDefault();
          if (!saving && canSave) {
            onSave({
              ak: ak.trim(),
              sk: sk.trim(),
              bucket: bucket.trim(),
              domain: domain.trim(),
              prefix: prefix.trim(),
            });
          }
        }}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span
              className="grid size-10 shrink-0 place-items-center rounded-2xl bg-sky-50 text-sky-600 ring-1 ring-sky-100 ring-inset"
              aria-hidden="true"
            >
              <CloudCog size={19} strokeWidth={1.8} />
            </span>
            <h2
              id={titleId}
              className="truncate text-xl font-semibold tracking-tight text-slate-950"
            >
              七牛云设置
            </h2>
          </div>
          <button
            type="button"
            className="grid size-8 shrink-0 place-items-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40"
            onClick={onClose}
            disabled={saving}
            aria-label="关闭"
          >
            <X size={17} strokeWidth={2} />
          </button>
        </div>

        <div className="mt-5 divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-slate-50/50 px-4">
          <label className="flex items-center gap-4 py-2.5">
            <span className={rowLabelClass}>AccessKey</span>
            <input
              value={ak}
              onChange={(event) => setAk(event.target.value)}
              maxLength={200}
              spellCheck={false}
              autoComplete="off"
              disabled={saving}
              className={rowInputClass}
            />
          </label>
          <label className="flex items-center gap-4 py-2.5">
            <span className={rowLabelClass}>SecretKey</span>
            <input
              type="password"
              value={sk}
              onChange={(event) => setSk(event.target.value)}
              maxLength={200}
              spellCheck={false}
              autoComplete="new-password"
              disabled={saving}
              placeholder={hasStoredSk ? "已保存，留空不修改" : undefined}
              className={rowInputClass}
            />
          </label>
          <label className="flex items-center gap-4 py-2.5">
            <span className={rowLabelClass}>Bucket</span>
            <input
              value={bucket}
              onChange={(event) => setBucket(event.target.value)}
              maxLength={200}
              spellCheck={false}
              autoComplete="off"
              disabled={saving}
              className={rowInputClass}
            />
          </label>
          <label className="flex items-center gap-4 py-2.5">
            <span className={rowLabelClass}>访问域名</span>
            <input
              value={domain}
              onChange={(event) => setDomain(event.target.value)}
              maxLength={500}
              spellCheck={false}
              autoComplete="off"
              placeholder="cdn.example.com"
              disabled={saving}
              className={rowInputClass}
            />
          </label>
          <label className="flex items-center gap-4 py-2.5">
            <span className={rowLabelClass}>存储目录</span>
            <input
              value={prefix}
              onChange={(event) => setPrefix(event.target.value)}
              maxLength={300}
              spellCheck={false}
              autoComplete="off"
              placeholder="例如 packages/dist，留空为根目录"
              disabled={saving}
              className={rowInputClass}
            />
          </label>
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            className="mr-auto grid size-10 shrink-0 place-items-center rounded-xl border border-sky-200 bg-white text-sky-600 shadow-sm transition hover:border-sky-300 hover:bg-sky-50 disabled:opacity-45"
            onClick={() => void handleTestNotification()}
            disabled={busy}
            aria-label="发送测试"
            title="发送测试：用已保存的钉钉通知配置发一条测试消息"
          >
            {testing ? (
              <LoaderCircle className="animate-spin" size={15} />
            ) : (
              <Send size={15} strokeWidth={2} />
            )}
          </button>
          <button
            type="button"
            className="inline-flex h-10 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-45"
            onClick={onClose}
            disabled={busy}
          >
            取消
          </button>
          <button
            type="submit"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-orange-600 px-4 text-sm font-semibold text-white shadow-sm shadow-orange-600/20 transition hover:bg-orange-500 disabled:opacity-45 disabled:shadow-none"
            disabled={saving || !canSave}
          >
            {saving && <LoaderCircle className="animate-spin" size={15} />}
            保存
          </button>
        </div>
      </form>
    </div>
  );
}
