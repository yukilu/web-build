import { useEffect, useId, useState } from "react";
import { BellRing, LoaderCircle, Send, X } from "lucide-react";
import type {
  DingtalkSettings,
  DingtalkSettingsInput,
} from "../../shared/types";

type DingtalkSettingsDialogProps = {
  open: boolean;
  settings: DingtalkSettings | null;
  saving: boolean;
  onSave: (input: DingtalkSettingsInput) => void;
  onTest: (input: DingtalkSettingsInput) => Promise<boolean>;
  onClose: () => void;
};

const rowInputClass =
  "h-10 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-800 transition focus:border-orange-400 focus:bg-white focus:outline-none focus:ring-4 focus:ring-orange-500/10 disabled:opacity-60";
const rowLabelClass =
  "w-24 shrink-0 text-sm font-medium text-slate-600";

export function DingtalkSettingsDialog({
  open,
  settings,
  saving,
  onSave,
  onTest,
  onClose,
}: DingtalkSettingsDialogProps) {
  const titleId = useId();
  const [enabled, setEnabled] = useState(false);
  const [webhook, setWebhook] = useState("");
  const [secret, setSecret] = useState("");
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }
    setEnabled(settings?.enabled ?? false);
    setWebhook(settings?.webhook ?? "");
    setSecret("");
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

  const hasStoredSecret = settings?.hasSecret ?? false;
  const canSave = !enabled || Boolean(webhook.trim());
  const busy = saving || testing;

  const handleTest = async () => {
    if (testing || saving || !webhook.trim()) {
      return;
    }
    setTesting(true);
    try {
      await onTest({
        enabled,
        webhook: webhook.trim(),
        secret: secret.trim(),
      });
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
        className="w-full max-w-2xl rounded-3xl border border-white/70 bg-white p-6 shadow-2xl shadow-slate-950/20 animate-modal-in"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onSubmit={(event) => {
          event.preventDefault();
          if (!saving && canSave) {
            onSave({
              enabled,
              webhook: webhook.trim(),
              secret: secret.trim(),
            });
          }
        }}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span
              className="grid size-10 shrink-0 place-items-center rounded-2xl bg-blue-50 text-blue-600 ring-1 ring-blue-100 ring-inset"
              aria-hidden="true"
            >
              <BellRing size={19} strokeWidth={1.8} />
            </span>
            <h2
              id={titleId}
              className="truncate text-xl font-semibold tracking-tight text-slate-950"
            >
              钉钉通知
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
          <div className="flex items-center gap-4 py-2.5">
            <span className={rowLabelClass}>启用通知</span>
            <button
              type="button"
              role="switch"
              aria-checked={enabled}
              aria-label="启用钉钉通知"
              onClick={() => setEnabled((value) => !value)}
              disabled={saving}
              className={`relative h-6 w-11 shrink-0 rounded-full transition ${
                enabled ? "bg-orange-600" : "bg-slate-300"
              } disabled:opacity-50`}
            >
              <span
                className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-all ${
                  enabled ? "left-[22px]" : "left-0.5"
                }`}
              />
            </button>
          </div>
          <label className="flex items-center gap-4 py-2.5">
            <span className={rowLabelClass}>Webhook</span>
            <textarea
              value={webhook}
              onChange={(event) => setWebhook(event.target.value)}
              rows={4}
              maxLength={1000}
              spellCheck={false}
              autoComplete="off"
              placeholder="https://oapi.dingtalk.com/robot/send?access_token=..."
              disabled={saving}
              className="min-h-[108px] min-w-0 flex-1 resize-y break-all rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm leading-5 text-slate-800 transition focus:border-orange-400 focus:bg-white focus:outline-none focus:ring-4 focus:ring-orange-500/10 disabled:opacity-60"
            />
          </label>
          <label className="flex items-center gap-4 py-2.5">
            <span className={rowLabelClass}>加签密钥</span>
            <input
              type="password"
              value={secret}
              onChange={(event) => setSecret(event.target.value)}
              maxLength={200}
              spellCheck={false}
              autoComplete="new-password"
              disabled={saving}
              placeholder={
                hasStoredSecret ? "已保存，留空不修改" : "可选，机器人加签安全设置"
              }
              className={rowInputClass}
            />
          </label>
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            className="mr-auto inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-blue-200 bg-white px-4 text-sm font-semibold text-blue-600 shadow-sm transition hover:border-blue-300 hover:bg-blue-50 disabled:opacity-45"
            onClick={() => void handleTest()}
            disabled={busy || !webhook.trim()}
          >
            {testing ? (
              <LoaderCircle className="animate-spin" size={15} />
            ) : (
              <Send size={15} strokeWidth={2} />
            )}
            发送测试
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
            disabled={busy || !canSave}
          >
            {saving && <LoaderCircle className="animate-spin" size={15} />}
            保存
          </button>
        </div>
      </form>
    </div>
  );
}
