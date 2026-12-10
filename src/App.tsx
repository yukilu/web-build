import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BellRing,
  ChevronRight,
  CircleAlert,
  CircleStop,
  CloudCog,
  FolderOpen,
  LoaderCircle,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Play,
  Power,
  RotateCcw,
  Settings2,
  SquareTerminal,
} from "lucide-react";
import type {
  DingtalkSettings,
  DingtalkSettingsInput,
  Project,
  ProjectSummary,
  QiniuSettings,
  QiniuSettingsInput,
  Run,
  RunSummary,
  SessionUser,
  TransferSettings,
  TransferSettingsInput,
} from "../shared/types";
import { api } from "./api";
import { AccountsPage } from "./components/AccountsPage";
import { ConfirmDialog } from "./components/ConfirmDialog";
import { DingtalkSettingsDialog } from "./components/DingtalkSettingsDialog";
import { LoginPage } from "./components/LoginPage";
import { LogTerminal } from "./components/LogTerminal";
import { ProjectEditor } from "./components/ProjectEditor";
import { UploadSettingsDialog } from "./components/UploadSettingsDialog";
import { RunHistory } from "./components/RunHistory";
import { RunDialog } from "./components/RunDialog";
import { Sidebar } from "./components/Sidebar";
import { Toast, type ToastState, type ToastTone } from "./components/Toast";
import { WelcomeScreen } from "./components/WelcomeScreen";
import {
  EMPTY_PROJECT_FORM,
  formsEqual,
  normalizeProjectForm,
  projectToForm,
  validateProjectForm,
  validateReleaseSuffix,
  type ProjectFormField,
  type ProjectFormState,
} from "./lib/projectForm";

type Mode = "welcome" | "create" | "edit";
type WorkspaceTab = "activity" | "config";
type AppView = "workspace" | "accounts";

const ACTIVE_TAB_KEY = "packforge.activeTab";
const SELECTED_PROJECT_KEY = "packforge.selectedProject";
const PACK_BUTTON_CLASS =
  "grid size-9 shrink-0 place-items-center rounded-xl border border-orange-200 bg-white text-orange-600 shadow-sm transition hover:-translate-y-0.5 hover:border-orange-300 hover:bg-orange-50 active:translate-y-0 disabled:translate-y-0 disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400 disabled:opacity-100 disabled:shadow-none";

type ConfirmRequest = {
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  action: () => void | Promise<void>;
};

function SidebarToggle({
  collapsed,
  onToggle,
}: {
  collapsed: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className="grid size-9 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white/80 text-slate-500 shadow-sm transition hover:bg-white hover:text-slate-900"
      onClick={onToggle}
      aria-label={collapsed ? "展开项目栏" : "收起项目栏"}
      title={collapsed ? "展开项目栏" : "收起项目栏"}
    >
      {collapsed ? (
        <PanelLeftOpen size={16} strokeWidth={1.9} aria-hidden="true" />
      ) : (
        <PanelLeftClose size={16} strokeWidth={1.9} aria-hidden="true" />
      )}
    </button>
  );
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const RUN_DEFAULTS_KEY = "packforge.runDefaults";

type RunDefaults = { upload: boolean; transfer: boolean; note: string };

function readRunDefaults(): RunDefaults | null {
  try {
    const raw = localStorage.getItem(RUN_DEFAULTS_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<RunDefaults>;
    return {
      upload: Boolean(parsed.upload),
      transfer: Boolean(parsed.transfer),
      note: typeof parsed.note === "string" ? parsed.note.slice(0, 120) : "",
    };
  } catch {
    return null;
  }
}

function toRunSummary(run: Run): RunSummary {
  return {
    id: run.id,
    projectId: run.projectId,
    status: run.status,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt,
    exitCode: run.exitCode,
    note: run.note,
    archiveName: run.archiveName,
    archiveSize: run.archiveSize,
    error: run.error,
    uploadStatus: run.uploadStatus,
    uploadUrl: run.uploadUrl,
    uploadedAt: run.uploadedAt,
    transferUrl: run.transferUrl,
  };
}

export default function App() {
  const [session, setSession] = useState<SessionUser | null | undefined>(
    undefined,
  );
  const [view, setView] = useState<AppView>("workspace");
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [mode, setMode] = useState<Mode>("welcome");
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(() => {
    try {
      return window.localStorage.getItem(ACTIVE_TAB_KEY) === "config"
        ? "config"
        : "activity";
    } catch {
      return "activity";
    }
  });
  const [historyCollapsed, setHistoryCollapsed] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(SELECTED_PROJECT_KEY);
    } catch {
      return null;
    }
  });
  const [form, setForm] = useState<ProjectFormState>({ ...EMPTY_PROJECT_FORM });
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [selectedRun, setSelectedRun] = useState<Run | null>(null);
  const [runningProjectId, setRunningProjectId] = useState<string | null>(null);
  const [booting, setBooting] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const [online, setOnline] = useState(false);
  const [saving, setSaving] = useState(false);
  const [starting, setStarting] = useState(false);
  const [runsLoading, setRunsLoading] = useState(false);
  const [runLoading, setRunLoading] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [serviceStopped, setServiceStopped] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [suffixDialogOpen, setSuffixDialogOpen] = useState(false);
  const [startSuffix, setStartSuffix] = useState("");
  const [transferStatus, setTransferStatus] = useState<TransferSettings>({
    available: false,
    reason: "",
    host: "",
    port: "22",
    username: "",
    remoteDirectory: "",
    publicUrlBase: "",
    hasSshPassword: false,
    hasSudoPassword: false,
  });
  const [transferSaving, setTransferSaving] = useState(false);
  const [runDefaults, setRunDefaults] = useState<RunDefaults | null>(() =>
    readRunDefaults(),
  );
  const [qiniuDialogOpen, setQiniuDialogOpen] = useState(false);
  const [qiniuSettings, setQiniuSettings] = useState<QiniuSettings | null>(null);
  const [qiniuSaving, setQiniuSaving] = useState(false);
  const [dingtalkDialogOpen, setDingtalkDialogOpen] = useState(false);
  const [dingtalkSettings, setDingtalkSettings] =
    useState<DingtalkSettings | null>(null);
  const [dingtalkSaving, setDingtalkSaving] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const runsRequestRef = useRef(0);
  const runRequestRef = useRef(0);
  const toastIdRef = useRef(0);
  const bootStartedRef = useRef(false);
  const autoUploadRunRef = useRef<string | null>(null);

  const selectedProject = useMemo(
    () => projects.find((project) => project.id === selectedId) ?? null,
    [projects, selectedId],
  );

  const isDirty = useMemo(() => {
    if (mode === "create") {
      return !formsEqual(form, EMPTY_PROJECT_FORM);
    }
    if (mode === "edit" && selectedProject) {
      return !formsEqual(form, projectToForm(selectedProject));
    }
    return false;
  }, [form, mode, selectedProject]);

  const canSave = mode !== "welcome" && validateProjectForm(form) === null;
  const busy = saving || starting;
  const latestRun = runs[0] ?? selectedProject?.lastRun ?? null;
  const projectIsRunning =
    Boolean(selectedId) &&
    (runningProjectId === selectedId || latestRun?.status === "running");
  const anyProjectRunning =
    Boolean(runningProjectId) ||
    projects.some((project) => project.lastRun?.status === "running");

  const notify = useCallback((tone: ToastTone, message: string) => {
    toastIdRef.current += 1;
    setToast({ id: toastIdRef.current, tone, message });
  }, []);

  useEffect(() => {
    if (!toast) {
      return;
    }
    const timer = window.setTimeout(() => setToast(null), 4600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    try {
      window.localStorage.setItem(ACTIVE_TAB_KEY, activeTab);
    } catch {
      // Persisting the tab is optional when storage is unavailable.
    }
  }, [activeTab]);

  useEffect(() => {
    try {
      if (selectedId) {
        window.localStorage.setItem(SELECTED_PROJECT_KEY, selectedId);
      } else {
        window.localStorage.removeItem(SELECTED_PROJECT_KEY);
      }
    } catch {
      // Persisting the selection is optional when storage is unavailable.
    }
  }, [selectedId]);

  useEffect(() => {
    document.title =
      mode === "edit" && selectedProject
        ? `${selectedProject.name} · Packforge`
        : "Packforge · 项目打包工作台";
  }, [mode, selectedProject]);

  useEffect(() => {
    if (!isDirty) {
      return;
    }
    const guard = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [isDirty]);

  const refreshProjects = useCallback(async (): Promise<ProjectSummary[] | null> => {
    try {
      const list = await api.listProjects();
      setProjects(list);
      setOnline(true);
      return list;
    } catch {
      setOnline(false);
      return null;
    }
  }, []);

  const loadRunDetail = useCallback(
    async (runId: string) => {
      const token = ++runRequestRef.current;
      setSelectedRunId(runId);
      setSelectedRun(null);
      setRunLoading(true);
      try {
        const detail = await api.getRun(runId);
        if (token !== runRequestRef.current) {
          return;
        }
        setSelectedRun(detail);
        setRuns((previous) =>
          previous.map((run) =>
            run.id === detail.id ? toRunSummary(detail) : run,
          ),
        );
        if (detail.status === "running") {
          setRunningProjectId(detail.projectId);
        }
      } catch (error) {
        if (token === runRequestRef.current) {
          notify("error", `读取运行记录失败：${errorMessage(error)}`);
        }
      } finally {
        if (token === runRequestRef.current) {
          setRunLoading(false);
        }
      }
    },
    [notify],
  );

  const loadRuns = useCallback(
    async (projectId: string, preferredRunId?: string) => {
      const token = ++runsRequestRef.current;
      runRequestRef.current += 1;
      setRunsLoading(true);
      setRuns([]);
      setSelectedRun(null);
      setSelectedRunId(null);
      setRunLoading(false);
      try {
        const list = await api.listRuns(projectId);
        if (token !== runsRequestRef.current) {
          return;
        }
        setRuns(list);
        const activeRun = list.find((run) => run.status === "running");
        setRunningProjectId((previous) => {
          if (activeRun) {
            return activeRun.projectId;
          }
          return previous === projectId ? null : previous;
        });
        const desiredRunId =
          preferredRunId && list.some((run) => run.id === preferredRunId)
            ? preferredRunId
            : list[0]?.id;
        if (desiredRunId) {
          await loadRunDetail(desiredRunId);
        }
      } catch (error) {
        if (token === runsRequestRef.current) {
          notify("error", `读取运行记录失败：${errorMessage(error)}`);
        }
      } finally {
        if (token === runsRequestRef.current) {
          setRunsLoading(false);
        }
      }
    },
    [loadRunDetail, notify],
  );

  const resetWorkspace = useCallback(() => {
    runsRequestRef.current += 1;
    runRequestRef.current += 1;
    setMode("welcome");
    setSelectedId(null);
    setForm({ ...EMPTY_PROJECT_FORM });
    setRuns([]);
    setSelectedRun(null);
    setSelectedRunId(null);
    setRunsLoading(false);
    setRunLoading(false);
  }, []);

  const applyProject = useCallback(
    (project: ProjectSummary) => {
      setMode("edit");
      setSelectedId(project.id);
      setForm(projectToForm(project));
      setRuns([]);
      setSelectedRun(null);
      setSelectedRunId(null);
      void loadRuns(project.id);
    },
    [loadRuns],
  );

  const bootstrap = useCallback(async () => {
    setBooting(true);
    setBootError(null);
    try {
      const [health, list, qiniu] = await Promise.all([
        api.health(),
        api.listProjects(),
        api.getQiniuSettings().catch(() => null),
      ]);
      setOnline(health.ok);
      if (qiniu) {
        setQiniuSettings(qiniu);
      }
      setProjects(list);
      const activeProject = list.find(
        (project) => project.lastRun?.status === "running",
      );
      setRunningProjectId(activeProject?.id ?? null);
      if (list.length > 0) {
        let savedId: string | null = null;
        try {
          savedId = window.localStorage.getItem(SELECTED_PROJECT_KEY);
        } catch {
          savedId = null;
        }
        const savedProject = savedId
          ? list.find((project) => project.id === savedId)
          : null;
        applyProject(savedProject ?? list[list.length - 1]);
      } else {
        resetWorkspace();
      }
    } catch (error) {
      setOnline(false);
      setBootError(errorMessage(error));
    } finally {
      setBooting(false);
    }
  }, [applyProject, resetWorkspace]);

  const endSession = useCallback(() => {
    bootStartedRef.current = false;
    setSession(null);
    setView("workspace");
    setProjects([]);
    setBootError(null);
    setBooting(true);
    resetWorkspace();
  }, [resetWorkspace]);

  useEffect(() => {
    let cancelled = false;
    api
      .me()
      .then((user) => {
        if (!cancelled) {
          setSession(user);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSession(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const handleUnauthorized = () => {
      endSession();
    };
    window.addEventListener("packforge:unauthorized", handleUnauthorized);
    return () =>
      window.removeEventListener(
        "packforge:unauthorized",
        handleUnauthorized,
      );
  }, [endSession]);

  useEffect(() => {
    if (!session) {
      return;
    }
    if (bootStartedRef.current) {
      return;
    }
    bootStartedRef.current = true;
    void bootstrap();
  }, [session, bootstrap]);

  const handleLoginSuccess = useCallback((user: SessionUser) => {
    setSession(user);
  }, []);

  const handleLogout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // The local session is cleared even if the server session expired.
    }
    endSession();
  }, [endSession]);

  useEffect(() => {
    if (
      latestRun?.status !== "running" &&
      selectedRun?.status !== "running"
    ) {
      return;
    }
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [latestRun?.status, selectedRun?.status]);

  const beginCreate = useCallback(() => {
    runsRequestRef.current += 1;
    runRequestRef.current += 1;
    const seedProject =
      selectedProject ?? projects[projects.length - 1] ?? null;
    setView("workspace");
    setMode("create");
    setActiveTab("config");
    setSelectedId(null);
    setForm({
      ...EMPTY_PROJECT_FORM,
      projectDir: seedProject?.projectDir ?? "",
      outputDir: seedProject?.outputDir ?? "",
    });
    setRuns([]);
    setSelectedRun(null);
    setSelectedRunId(null);
    setRunsLoading(false);
    setRunLoading(false);
  }, [projects, selectedProject]);

  const requestConfirmation = useCallback(
    (request: ConfirmRequest) => {
      setConfirmRequest(request);
    },
    [],
  );

  const requestServiceControl = useCallback(
    (action: "stop" | "restart") => {
      const runningWarning = anyProjectRunning
        ? "当前有打包任务正在进行，请等待完成后再操作。"
        : "";
      const unsavedWarning = isDirty ? "未保存的配置会丢失。" : "";
      requestConfirmation({
        title: action === "stop" ? "停止服务？" : "重启服务？",
        description:
          action === "stop"
            ? `停止后网页将无法继续使用，需要双击桌面 Build 重新启动。${runningWarning}${unsavedWarning}`
            : `服务会短暂断开并自动重启，页面恢复后会自动刷新。${runningWarning}${unsavedWarning}`,
        confirmLabel: action === "stop" ? "停止服务" : "重启服务",
        destructive: action === "stop",
        action: async () => {
          if (action === "stop") {
            await api.stopService();
            setServiceStopped(true);
            return;
          }
          const before = await api.health();
          await api.restartService();
          setRestarting(true);
          void (async () => {
            const deadline = Date.now() + 30000;
            while (Date.now() < deadline) {
              await new Promise((resolve) => window.setTimeout(resolve, 500));
              try {
                const health = await api.health();
                if (health.processId !== before.processId) {
                  window.location.reload();
                  return;
                }
              } catch {
                // The restarted service is still starting up.
              }
            }
            setRestarting(false);
            setServiceStopped(true);
            notify("error", "服务重启超时，请双击桌面 Build 重新启动。");
          })();
        },
      });
    },
    [anyProjectRunning, isDirty, notify, requestConfirmation],
  );

  const guardUnsaved = useCallback(
    (action: () => void) => {
      if (!isDirty) {
        action();
        return;
      }
      requestConfirmation({
        title: "放弃未保存的修改？",
        description: "当前表单还有未保存的配置，继续操作会丢失这些修改。",
        confirmLabel: "放弃修改",
        destructive: true,
        action,
      });
    },
    [isDirty, requestConfirmation],
  );

  const handleCreate = useCallback(() => {
    if (busy) {
      return;
    }
    guardUnsaved(beginCreate);
  }, [beginCreate, busy, guardUnsaved]);

  const handleProjectSelect = useCallback(
    (project: ProjectSummary) => {
      if (busy) {
        return;
      }
      setView("workspace");
      if (mode === "edit" && selectedId === project.id) {
        return;
      }
      guardUnsaved(() => applyProject(project));
    },
    [applyProject, busy, guardUnsaved, mode, selectedId],
  );

  const handleFormChange = useCallback(
    (field: ProjectFormField, value: string) => {
      setForm((previous) => ({ ...previous, [field]: value }));
    },
    [],
  );

  const saveProject = useCallback(
    async (options?: { silent?: boolean }): Promise<ProjectSummary | null> => {
      if (mode === "welcome") {
        return null;
      }
      const validation = validateProjectForm(form);
      if (validation) {
        notify("error", validation);
        return null;
      }
      if (mode === "edit" && !selectedId) {
        notify("error", "项目不存在，请刷新后重试");
        return null;
      }

      const creating = mode === "create";
      const payload = normalizeProjectForm(form);
      setSaving(true);
      try {
        const saved: Project = creating
          ? await api.createProject(payload)
          : await api.updateProject(selectedId!, payload);

        let freshList: ProjectSummary[] | null = null;
        try {
          freshList = await api.listProjects();
          setProjects(freshList);
          setOnline(true);
        } catch {
          setOnline(false);
          setProjects((previous) => {
            const existing = previous.some((project) => project.id === saved.id);
            if (existing) {
              return previous.map((project) =>
                project.id === saved.id ? { ...saved, lastRun: project.lastRun } : project,
              );
            }
            return [...previous, { ...saved, lastRun: null }];
          });
        }

        const fresh = freshList?.find((project) => project.id === saved.id);
        const summary: ProjectSummary = fresh ?? {
          ...saved,
          lastRun: null,
        };

        setMode("edit");
        setSelectedId(saved.id);
        setForm(projectToForm(saved));
        if (!options?.silent) {
          notify("success", creating ? "项目已创建" : "配置已保存");
        }
        if (creating) {
          await loadRuns(saved.id);
        }
        return summary;
      } catch (error) {
        notify("error", errorMessage(error));
        return null;
      } finally {
        setSaving(false);
      }
    },
    [form, loadRuns, mode, notify, selectedId],
  );

  const handleSubmit = useCallback(() => {
    if (saving || starting || !canSave) {
      return;
    }
    void saveProject();
  }, [canSave, saveProject, saving, starting]);

  const startPackaging = useCallback(
    async (
      suffix?: string,
      uploadAfter = false,
      transferAfter = false,
      note = "",
    ) => {
      if (saving || starting || anyProjectRunning) {
        return;
      }

      let project = selectedProject;
      if (mode === "create" || isDirty) {
        project = await saveProject({ silent: true });
        if (!project) {
          return;
        }
      }
      if (!project) {
        notify("error", "请先保存项目配置");
        return;
      }

      setStarting(true);
      try {
        const run = await api.startRun(project.id, {
          suffix,
          upload: uploadAfter,
          transfer: transferAfter,
          note,
        });
        if (uploadAfter) {
          autoUploadRunRef.current = run.id;
        }
        const summary = toRunSummary(run);
        setRuns((previous) => [
          summary,
          ...previous.filter((item) => item.id !== run.id),
        ]);
        setSelectedRun(run);
        setSelectedRunId(run.id);
        setRunningProjectId(project.id);
        setActiveTab("activity");
        setSuffixDialogOpen(false);
        setProjects((previous) =>
          previous.map((item) =>
            item.id === project.id
              ? {
                  ...item,
                  lastRun: summary,
                  ...(suffix !== undefined ? { releaseSuffix: suffix } : {}),
                }
              : item,
          ),
        );
        if (suffix !== undefined) {
          setForm((previous) => ({ ...previous, releaseSuffix: suffix }));
        }
        notify(
          "info",
          uploadAfter || transferAfter
            ? "打包任务已启动，完成后自动上传"
            : "打包任务已启动",
        );
      } catch (error) {
        notify("error", errorMessage(error));
        void loadRuns(project.id);
        void refreshProjects();
      } finally {
        setStarting(false);
      }
    },
    [
      anyProjectRunning,
      isDirty,
      loadRuns,
      mode,
      notify,
      refreshProjects,
      saveProject,
      saving,
      selectedProject,
      starting,
    ],
  );

  const handleOpenRunDialog = useCallback(async () => {
    if (saving || starting) {
      return;
    }
    if (anyProjectRunning) {
      notify("info", "已有项目正在运行，请等待完成后再开始");
      return;
    }
    try {
      setTransferStatus(await api.getTransferStatus());
    } catch {
      setTransferStatus((previous) => ({
        ...previous,
        available: false,
        reason: "无法检查文件中转站状态",
      }));
    }
    setStartSuffix(selectedProject?.releaseSuffix ?? form.releaseSuffix ?? "");
    setSuffixDialogOpen(true);
  }, [
    anyProjectRunning,
    form.releaseSuffix,
    notify,
    saving,
    selectedProject,
    starting,
  ]);

  const handleConfirmRun = useCallback(
    (
      suffix: string,
      uploadAfter: boolean,
      transferAfter: boolean,
      note: string,
    ) => {
      if (suffix) {
        const validation = validateReleaseSuffix(suffix);
        if (validation) {
          notify("error", validation);
          return;
        }
      }
      const remembered: RunDefaults = {
        upload: uploadAfter,
        transfer: transferAfter,
        note,
      };
      setRunDefaults(remembered);
      try {
        localStorage.setItem(RUN_DEFAULTS_KEY, JSON.stringify(remembered));
      } catch {
        /* localStorage 不可用时仅本次会话记住 */
      }
      void startPackaging(suffix, uploadAfter, transferAfter, note);
    },
    [notify, startPackaging],
  );

  const openUploadSettings = useCallback(async () => {
    try {
      setQiniuSettings(await api.getQiniuSettings());
    } catch (error) {
      notify("error", errorMessage(error));
    }
    try {
      setTransferStatus(await api.getTransferStatus());
    } catch {
      /* 状态读取失败时保留默认值，弹窗会显示未配置原因 */
    }
    setQiniuDialogOpen(true);
  }, [notify]);

  const openDingtalkSettings = useCallback(async () => {
    try {
      setDingtalkSettings(await api.getDingtalkSettings());
    } catch (error) {
      notify("error", errorMessage(error));
    }
    setDingtalkDialogOpen(true);
  }, [notify]);

  const handleSaveDingtalk = useCallback(
    async (input: DingtalkSettingsInput) => {
      setDingtalkSaving(true);
      try {
        const saved = await api.saveDingtalkSettings(input);
        setDingtalkSettings(saved);
        setDingtalkDialogOpen(false);
        notify("success", "通知设置已保存");
      } catch (error) {
        notify("error", errorMessage(error));
      } finally {
        setDingtalkSaving(false);
      }
    },
    [notify],
  );

  const handleTestDingtalk = useCallback(
    async (input: DingtalkSettingsInput): Promise<boolean> => {
      try {
        await api.testDingtalkSettings(input);
        notify("success", "测试消息已发送，请查看钉钉群");
        return true;
      } catch (error) {
        notify("error", errorMessage(error));
        return false;
      }
    },
    [notify],
  );

  const handleSaveQiniu = useCallback(
    async (input: QiniuSettingsInput) => {
      setQiniuSaving(true);
      try {
        const saved = await api.saveQiniuSettings(input);
        setQiniuSettings(saved);
        setQiniuDialogOpen(false);
        notify("success", "七牛云配置已保存");
      } catch (error) {
        notify("error", errorMessage(error));
      } finally {
        setQiniuSaving(false);
      }
    },
    [notify],
  );

  const handleSaveTransfer = useCallback(
    async (input: TransferSettingsInput) => {
      setTransferSaving(true);
      try {
        const saved = await api.saveTransferSettings(input);
        setTransferStatus(saved);
        setQiniuDialogOpen(false);
        notify("success", "上传设置已保存");
      } catch (error) {
        notify("error", errorMessage(error));
      } finally {
        setTransferSaving(false);
      }
    },
    [notify],
  );

  const handleCancelRun = useCallback(() => {
    const run = selectedRun;
    if (!run || run.status !== "running") {
      return;
    }
    requestConfirmation({
      title: "中止当前任务？",
      description:
        "构建进程会被立即终止，本次任务将标记为失败；输出的临时文件会被清理，已生成的 ZIP 不受影响。",
      confirmLabel: "中止任务",
      destructive: true,
      action: async () => {
        await api.cancelRun(run.id);
        notify("info", "已发送中止指令");
      },
    });
  }, [notify, requestConfirmation, selectedRun]);

  const handleSelectRun = useCallback(
    (runId: string) => {
      if (runId === selectedRunId && !runLoading) {
        return;
      }
      void loadRunDetail(runId);
    },
    [loadRunDetail, runLoading, selectedRunId],
  );

  const handleRefreshHistory = useCallback(() => {
    if (!selectedId) {
      return;
    }
    void loadRuns(selectedId, selectedRunId ?? undefined);
    void refreshProjects();
  }, [loadRuns, refreshProjects, selectedId, selectedRunId]);

  const handleDelete = useCallback(() => {
    const project = selectedProject;
    if (!project) {
      return;
    }
    if (projectIsRunning || project.lastRun?.status === "running") {
      notify("error", "项目正在打包，暂时不能删除");
      return;
    }
    requestConfirmation({
      title: "删除这个项目？",
      description: `「${project.name}」的配置与运行记录会从本地 SQLite 中删除，已经生成的 ZIP 文件会保留在输出目录中。`,
      confirmLabel: "删除项目",
      destructive: true,
      action: async () => {
        await api.deleteProject(project.id);
        const remaining = projects.filter((item) => item.id !== project.id);
        setProjects(remaining);
        if (remaining.length > 0) {
          applyProject(remaining[0]);
        } else {
          resetWorkspace();
        }
        notify("success", "项目已删除");
      },
    });
  }, [
    applyProject,
    notify,
    projectIsRunning,
    projects,
    requestConfirmation,
    resetWorkspace,
    selectedProject,
  ]);

  const handleConfirm = useCallback(async () => {
    if (!confirmRequest || confirmBusy) {
      return;
    }
    setConfirmBusy(true);
    try {
      await confirmRequest.action();
      setConfirmRequest(null);
    } catch (error) {
      notify("error", errorMessage(error));
    } finally {
      setConfirmBusy(false);
    }
  }, [confirmBusy, confirmRequest, notify]);

  useEffect(() => {
    if (
      !selectedRun ||
      (selectedRun.status !== "running" &&
        selectedRun.uploadStatus !== "uploading")
    ) {
      return;
    }
    const runId = selectedRun.id;
    const projectId = selectedRun.projectId;
    let disposed = false;
    let failures = 0;
    let timer = 0;
    let lastRunStatus = selectedRun.status;
    let lastUploadStatus = selectedRun.uploadStatus ?? null;
    let uploadWait = autoUploadRunRef.current === runId ? 8 : 0;

    const poll = async () => {
      try {
        const updated = await api.getRun(runId);
        if (disposed) {
          return;
        }
        failures = 0;
        const previousRunStatus = lastRunStatus;
        const previousUploadStatus = lastUploadStatus;
        lastRunStatus = updated.status;
        lastUploadStatus = updated.uploadStatus ?? null;

        setSelectedRun((previous) =>
          previous && previous.id === runId ? updated : previous,
        );
        setRuns((previous) =>
          previous.map((run) =>
            run.id === updated.id ? toRunSummary(updated) : run,
          ),
        );
        setProjects((previous) =>
          previous.map((project) =>
            project.id === updated.projectId
              ? { ...project, lastRun: toRunSummary(updated) }
              : project,
          ),
        );
        if (previousRunStatus === "running" && updated.status !== "running") {
          setRunningProjectId((previous) =>
            previous === projectId ? null : previous,
          );
          void refreshProjects();
          if (updated.status === "success") {
            notify(
              "success",
              updated.archiveName
                ? `打包完成 · ${updated.archiveName}`
                : "打包完成",
            );
          } else {
            notify(
              "error",
              updated.error ? `打包失败：${updated.error}` : "打包失败，请查看日志",
            );
          }
        }
        if (
          previousUploadStatus === "uploading" &&
          lastUploadStatus !== "uploading"
        ) {
          if (lastUploadStatus === "success") {
            notify("success", "已上传到七牛云，可在控制台底部复制地址");
          } else if (lastUploadStatus === "failed") {
            notify(
              "error",
              updated.uploadError
                ? `上传失败：${updated.uploadError}`
                : "上传失败，请重试",
            );
          }
        }
        if (updated.status !== "running" && lastUploadStatus !== "uploading") {
          if (uploadWait > 0 && lastUploadStatus === null) {
            uploadWait -= 1;
          } else {
            disposed = true;
            window.clearInterval(timer);
            if (autoUploadRunRef.current === runId) {
              autoUploadRunRef.current = null;
            }
          }
        }
      } catch {
        if (disposed) {
          return;
        }
        failures += 1;
        if (failures >= 3) {
          disposed = true;
          window.clearInterval(timer);
          notify("error", "无法同步运行状态，请刷新运行记录");
        }
      }
    };

    void poll();
    timer = window.setInterval(poll, 900);
    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }, [
    notify,
    refreshProjects,
    selectedRun?.id,
    selectedRun?.status,
    selectedRun?.uploadStatus,
  ]);

  useEffect(() => {
    if (!anyProjectRunning) {
      return;
    }
    let cancelled = false;

    const syncActiveProject = async () => {
      const list = await refreshProjects();
      if (cancelled || !list) {
        return;
      }
      const activeProject = list.find(
        (project) => project.lastRun?.status === "running",
      );
      setRunningProjectId(activeProject?.id ?? null);
    };

    void syncActiveProject();
    const timer = window.setInterval(() => {
      void syncActiveProject();
    }, 1200);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [anyProjectRunning, refreshProjects]);

  if (session === null) {
    return <LoginPage onSuccess={handleLoginSuccess} />;
  }

  if (session === undefined || booting) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 p-6">
        <div className="flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-5 py-4 text-slate-300 shadow-2xl animate-fade-in">
          <span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-orange-400 to-orange-600 text-white shadow-lg shadow-orange-950/40">
            <FolderOpen size={18} strokeWidth={1.8} aria-hidden="true" />
          </span>
          <span className="text-sm font-semibold tracking-[0.16em] text-white">
            PACKFORGE
          </span>
          <span className="mx-1 hidden h-5 w-px bg-white/10 sm:block" />
          <LoaderCircle className="animate-spin text-orange-300" size={18} />
          <span className="text-sm text-slate-400">正在连接本地打包引擎</span>
        </div>
      </div>
    );
  }

  if (bootError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 p-6">
        <div className="w-full max-w-md rounded-3xl border border-white/10 bg-white/[0.04] p-8 text-center shadow-2xl animate-modal-in">
          <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-rose-500/10 text-rose-300 ring-1 ring-rose-400/15">
            <CircleAlert size={24} strokeWidth={1.8} />
          </span>
          <span className="mt-5 block font-mono text-sm tracking-[0.16em] text-rose-300 uppercase">
            Engine unreachable
          </span>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white">
            无法连接本地服务
          </h1>
          <p className="mt-3 text-sm leading-6 text-slate-400">{bootError}</p>
          <button
            type="button"
            className="mt-6 inline-flex h-11 items-center justify-center rounded-xl bg-orange-600 px-5 text-sm font-semibold text-white shadow-lg shadow-orange-950/30 transition hover:bg-orange-500"
            onClick={() => void bootstrap()}
          >
            重新连接
          </button>
          <small className="mt-4 block text-sm text-slate-500">
            请确认后端服务已启动，并监听 127.0.0.1:4310。
          </small>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="min-h-screen lg:flex">
        <div
          className={`overflow-hidden transition-all duration-300 ease-in-out lg:sticky lg:top-0 lg:h-screen lg:shrink-0 ${
            sidebarCollapsed
              ? "max-h-0 opacity-0 lg:max-h-none lg:w-0"
              : "max-h-[420px] opacity-100 lg:max-h-none lg:w-[264px]"
          }`}
          aria-hidden={sidebarCollapsed}
          inert={sidebarCollapsed}
        >
          <Sidebar
            projects={projects}
            selectedId={selectedId}
            runningProjectId={runningProjectId}
            busy={busy}
            user={session}
            accountsActive={view === "accounts"}
            onCreate={handleCreate}
            onSelect={handleProjectSelect}
            onOpenAccounts={() => setView("accounts")}
            onLogout={() => void handleLogout()}
          />
        </div>

        <main
          className={`app-grid flex min-h-screen min-w-0 flex-1 flex-col overflow-x-clip px-4 pt-4 pb-4 sm:px-6 lg:px-8 ${
            view === "workspace" &&
            mode !== "welcome" &&
            activeTab === "activity"
              ? "xl:h-screen xl:overflow-hidden"
              : ""
          }`}
        >
          {view === "accounts" ? (
            <AccountsPage
              currentUser={session}
              onBack={() => setView("workspace")}
              notify={notify}
            />
          ) : mode === "welcome" ? (
            <>
              <header className="flex items-center justify-between gap-4 py-1">
                <div className="flex min-w-0 items-center gap-2">
                  <SidebarToggle
                    collapsed={sidebarCollapsed}
                    onToggle={() => setSidebarCollapsed((value) => !value)}
                  />
                  <span className="flex items-center gap-1.5 font-mono text-sm text-slate-400">
                    工作区 <ChevronRight size={14} /> 概览
                  </span>
                </div>
                <span
                  className={`inline-flex items-center gap-2 font-mono text-sm font-medium ${
                    online ? "text-emerald-600" : "text-rose-600"
                  }`}
                >
                  <span
                    className={`size-1.5 rounded-full ${
                      online
                        ? "bg-emerald-500 shadow-[0_0_0_4px_rgba(16,185,129,0.1)]"
                        : "bg-rose-500"
                    }`}
                  />
                  <span className="hidden sm:inline">
                    {online ? "LOCAL ENGINE ONLINE" : "LOCAL ENGINE OFFLINE"}
                  </span>
                  <span className="sm:hidden">
                    {online ? "ONLINE" : "OFFLINE"}
                  </span>
                </span>
              </header>
              <WelcomeScreen onCreate={handleCreate} />
            </>
          ) : (
            <>
              <header className="mb-2 flex shrink-0 flex-wrap items-center gap-2 rounded-2xl border border-slate-200/80 bg-white/75 p-2 shadow-sm backdrop-blur lg:grid lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
                <div
                  className="order-1 flex min-w-0 flex-1 items-center gap-2 px-1 lg:order-none"
                  title={form.projectDir || undefined}
                >
                  <SidebarToggle
                    collapsed={sidebarCollapsed}
                    onToggle={() => setSidebarCollapsed((value) => !value)}
                  />
                  <FolderOpen
                    size={16}
                    strokeWidth={1.8}
                    aria-hidden="true"
                    className="shrink-0 text-slate-400"
                  />
                  <span className="min-w-0 truncate font-mono text-sm text-slate-600">
                    {form.projectDir || "尚未选择项目文件夹"}
                  </span>
                  <button
                    type="button"
                    className={PACK_BUTTON_CLASS}
                    onClick={handleOpenRunDialog}
                    disabled={!canSave || anyProjectRunning || busy}
                    aria-label="开始打包"
                    title="开始打包"
                  >
                    {starting || projectIsRunning ? (
                      <LoaderCircle className="animate-spin" size={16} />
                    ) : (
                      <Play size={16} fill="currentColor" strokeWidth={2} />
                    )}
                  </button>
                </div>

                <div
                  className="order-3 flex w-full min-w-0 items-center gap-1 rounded-xl bg-slate-100/80 p-1 lg:order-none lg:w-auto lg:justify-self-center"
                  role="tablist"
                  aria-label="工作区视图"
                >
                  <button
                    type="button"
                    role="tab"
                    id="workspace-tab-activity"
                    aria-selected={activeTab === "activity"}
                    aria-controls="workspace-panel-activity"
                    className={`inline-flex h-9 flex-1 items-center justify-center gap-2 rounded-xl px-2.5 text-sm font-semibold whitespace-nowrap transition lg:flex-none lg:px-3 ${
                      activeTab === "activity"
                        ? "bg-slate-950 text-white shadow-sm"
                        : "text-slate-500 hover:bg-white hover:text-slate-900"
                    }`}
                    onClick={() => setActiveTab("activity")}
                  >
                    <SquareTerminal
                      size={16}
                      strokeWidth={1.9}
                      aria-hidden="true"
                      className={
                        activeTab === "activity" ? "text-orange-400" : ""
                      }
                    />
                    控制台
                    {projectIsRunning && (
                      <span className="size-1.5 rounded-full bg-amber-400" aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    id="workspace-tab-config"
                    aria-selected={activeTab === "config"}
                    aria-controls="workspace-panel-config"
                    className={`inline-flex h-9 flex-1 items-center justify-center gap-2 rounded-xl px-2.5 text-sm font-semibold whitespace-nowrap transition lg:flex-none lg:px-3 ${
                      activeTab === "config"
                        ? "bg-slate-950 text-white shadow-sm"
                        : "text-slate-500 hover:bg-white hover:text-slate-900"
                    }`}
                    onClick={() => setActiveTab("config")}
                  >
                    <Settings2
                      size={16}
                      strokeWidth={1.9}
                      aria-hidden="true"
                      className={
                        activeTab === "config" ? "text-orange-400" : ""
                      }
                    />
                    配置
                    {isDirty && (
                      <span
                        className="size-1.5 rounded-full bg-orange-500"
                        title="有未保存的修改"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                </div>

                <div className="order-2 flex shrink-0 items-center justify-end gap-1.5 lg:order-none lg:justify-self-end">
                  {selectedRun?.status === "running" && (
                    <button
                      type="button"
                      className="grid size-9 shrink-0 place-items-center rounded-xl border border-rose-200 bg-rose-50 text-rose-600 shadow-sm transition hover:border-rose-300 hover:bg-rose-100"
                      onClick={handleCancelRun}
                      aria-label="中止任务"
                      title="中止当前任务"
                    >
                      <CircleStop size={16} strokeWidth={1.9} aria-hidden="true" />
                    </button>
                  )}
                  <button
                    type="button"
                    className="grid size-9 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white/80 text-slate-500 shadow-sm transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-600"
                    onClick={() => void openDingtalkSettings()}
                    aria-label="钉钉通知"
                    title="钉钉通知"
                  >
                    <BellRing size={16} strokeWidth={1.9} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="grid size-9 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white/80 text-slate-500 shadow-sm transition hover:border-sky-200 hover:bg-sky-50 hover:text-sky-600"
                    onClick={() => void openUploadSettings()}
                    aria-label="上传设置"
                    title="上传设置"
                  >
                    <CloudCog size={16} strokeWidth={1.9} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="grid size-9 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white/80 text-slate-500 shadow-sm transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                    onClick={() => requestServiceControl("stop")}
                    disabled={busy || serviceStopped || restarting}
                    aria-label="停止服务"
                    title="停止服务"
                  >
                    <Power size={16} strokeWidth={1.9} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="grid size-9 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white/80 text-slate-500 shadow-sm transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-600 disabled:opacity-40"
                    onClick={() => requestServiceControl("restart")}
                    disabled={busy || serviceStopped || restarting}
                    aria-label="重启服务"
                    title="重启服务"
                  >
                    <RotateCcw size={16} strokeWidth={1.9} aria-hidden="true" />
                  </button>
                  {activeTab === "activity" && (
                    <button
                      type="button"
                      className="grid size-9 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white/80 text-slate-500 shadow-sm transition hover:bg-white hover:text-slate-900"
                      aria-expanded={!historyCollapsed}
                      aria-controls="run-history-panel"
                      aria-label={historyCollapsed ? "展开运行记录" : "收起运行记录"}
                      onClick={() => setHistoryCollapsed((collapsed) => !collapsed)}
                      title={historyCollapsed ? "展开运行记录" : "收起运行记录"}
                    >
                      {historyCollapsed ? (
                        <PanelRightOpen size={16} strokeWidth={1.9} aria-hidden="true" />
                      ) : (
                        <PanelRightClose size={16} strokeWidth={1.9} aria-hidden="true" />
                      )}
                    </button>
                  )}
                </div>
              </header>

              {activeTab === "activity" ? (
                <section
                  id="workspace-panel-activity"
                  role="tabpanel"
                  aria-labelledby="workspace-tab-activity"
                  className="flex flex-col animate-fade-in xl:min-h-0 xl:flex-1"
                >
                  <div
                    className={`grid min-h-0 gap-4 xl:flex-1 xl:grid-rows-1 ${
                      historyCollapsed
                        ? ""
                        : "xl:grid-cols-[minmax(0,1fr)_300px]"
                    }`}
                  >
                    <LogTerminal run={selectedRun} loading={runLoading} />
                    {!historyCollapsed && (
                      <RunHistory
                        runs={runs}
                        selectedRunId={selectedRunId}
                        loading={runsLoading}
                        enabled={mode === "edit"}
                        now={now}
                        onSelect={handleSelectRun}
                        onRefresh={handleRefreshHistory}
                      />
                    )}
                  </div>
                </section>
              ) : (
                <section
                  id="workspace-panel-config"
                  role="tabpanel"
                  aria-labelledby="workspace-tab-config"
                  className="animate-fade-in"
                >
                  <ProjectEditor
                    mode={mode}
                    form={form}
                    dirty={isDirty}
                    saving={saving}
                    canSave={canSave}
                    busy={busy}
                    projectIsRunning={projectIsRunning}
                    onChange={handleFormChange}
                    onSubmit={handleSubmit}
                    onDelete={mode === "edit" ? handleDelete : undefined}
                  />
                </section>
              )}

            </>
          )}
        </main>
      </div>

      {restarting && (
        <div className="fixed inset-0 z-[70] grid place-items-center p-4">
          <div className="flex w-full max-w-sm flex-col items-center gap-4 rounded-3xl border border-white/10 bg-slate-900 px-8 py-8 text-center text-white shadow-2xl">
            <LoaderCircle
              size={28}
              className="animate-spin text-orange-400"
              aria-hidden="true"
            />
            <div>
              <p className="text-lg font-semibold">正在重启服务</p>
              <p className="mt-1.5 text-sm leading-6 text-slate-400">
                服务恢复后页面会自动刷新。
              </p>
            </div>
          </div>
        </div>
      )}

      {serviceStopped && (
        <div className="fixed inset-0 z-[70] grid place-items-center p-4">
          <div className="flex w-full max-w-sm flex-col items-center gap-4 rounded-3xl border border-white/10 bg-slate-900 px-8 py-8 text-center text-white shadow-2xl">
            <span className="grid size-12 place-items-center rounded-2xl bg-rose-500/15 text-rose-300 ring-1 ring-rose-400/20 ring-inset">
              <Power size={22} strokeWidth={1.9} aria-hidden="true" />
            </span>
            <div>
              <p className="text-lg font-semibold">服务已停止</p>
              <p className="mt-1.5 text-sm leading-6 text-slate-400">
                双击桌面「Build」快捷方式即可重新启动服务。
              </p>
            </div>
          </div>
        </div>
      )}

      <RunDialog
        open={suffixDialogOpen}
        initialSuffix={startSuffix}
        busy={busy}
        uploadReady={qiniuSettings?.configured ?? false}
        transferAvailable={transferStatus.available}
        transferReason={transferStatus.reason}
        defaults={runDefaults}
        onCancel={() => {
          if (!busy) {
            setSuffixDialogOpen(false);
          }
        }}
        onConfirm={handleConfirmRun}
      />

      <UploadSettingsDialog
        open={qiniuDialogOpen}
        qiniu={qiniuSettings}
        qiniuSaving={qiniuSaving}
        transfer={transferStatus}
        transferSaving={transferSaving}
        onSaveQiniu={(input) => void handleSaveQiniu(input)}
        onSaveTransfer={(input) => void handleSaveTransfer(input)}
        onTestNotification={() =>
          handleTestDingtalk({ enabled: false, webhook: "", secret: "" })
        }
        onClose={() => {
          if (!qiniuSaving && !transferSaving) {
            setQiniuDialogOpen(false);
          }
        }}
      />

      <DingtalkSettingsDialog
        open={dingtalkDialogOpen}
        settings={dingtalkSettings}
        saving={dingtalkSaving}
        onSave={(input) => void handleSaveDingtalk(input)}
        onTest={handleTestDingtalk}
        onClose={() => {
          if (!dingtalkSaving) {
            setDingtalkDialogOpen(false);
          }
        }}
      />

      <Toast toast={toast} onClose={() => setToast(null)} />
      <ConfirmDialog
        open={confirmRequest !== null}
        title={confirmRequest?.title ?? ""}
        description={confirmRequest?.description ?? ""}
        confirmLabel={confirmRequest?.confirmLabel ?? "确认"}
        destructive={confirmRequest?.destructive}
        busy={confirmBusy}
        onConfirm={() => void handleConfirm()}
        onCancel={() => {
          if (!confirmBusy) {
            setConfirmRequest(null);
          }
        }}
      />
    </>
  );
}
