import type {
  AccountUser,
  DingtalkSettings,
  DingtalkSettingsInput,
  DirectoryListing,
  HealthResponse,
  Project,
  ProjectInput,
  ProjectSummary,
  QiniuSettings,
  QiniuSettingsInput,
  Run,
  RunSummary,
  SessionUser,
  TransferSettings,
  TransferSettingsInput,
} from "../shared/types";

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("X-Packforge-Client", "web");
  if (init.body !== undefined) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`/api${path}`, { ...init, headers });
  if (response.status === 401 && !path.startsWith("/auth/login")) {
    window.dispatchEvent(new Event("packforge:unauthorized"));
  }
  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const message =
      payload &&
      typeof payload === "object" &&
      "error" in payload &&
      typeof (payload as { error: unknown }).error === "string"
        ? (payload as { error: string }).error
        : `请求失败（HTTP ${response.status}）`;
    throw new ApiError(message, response.status);
  }

  return payload as T;
}

export const api = {
  health: () => request<HealthResponse>("/health"),
  me: () => request<SessionUser>("/auth/me"),
  login: (username: string, password: string) =>
    request<{ user: SessionUser }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),
  logout: () => request<void>("/auth/logout", { method: "POST" }),
  listUsers: () => request<AccountUser[]>("/users"),
  createUser: (username: string, password: string) =>
    request<AccountUser>("/users", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),
  updateUser: (id: string, username: string, enabled: boolean) =>
    request<AccountUser>(`/users/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify({ username, enabled }),
    }),
  deleteUser: (id: string) =>
    request<void>(`/users/${encodeURIComponent(id)}`, { method: "DELETE" }),
  resetUserPassword: (
    id: string,
    password: string,
    currentPassword?: string,
  ) =>
    request<AccountUser>(`/users/${encodeURIComponent(id)}/password`, {
      method: "POST",
      body: JSON.stringify({
        password,
        ...(currentPassword !== undefined ? { currentPassword } : {}),
      }),
    }),
  stopService: () =>
    request<{ ok: boolean }>("/service/stop", { method: "POST" }),
  restartService: () =>
    request<{ ok: boolean }>("/service/restart", { method: "POST" }),
  listProjects: () => request<ProjectSummary[]>("/projects"),
  createProject: (input: ProjectInput) =>
    request<Project>("/projects", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  updateProject: (id: string, input: ProjectInput) =>
    request<Project>(`/projects/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(input),
    }),
  deleteProject: (id: string) =>
    request<void>(`/projects/${encodeURIComponent(id)}`, { method: "DELETE" }),
  listRuns: (projectId: string) =>
    request<RunSummary[]>(`/projects/${encodeURIComponent(projectId)}/runs`),
  startRun: (
    projectId: string,
    options: {
      suffix?: string;
      upload?: boolean;
      transfer?: boolean;
      note?: string;
    } = {},
  ) =>
    request<Run>(`/projects/${encodeURIComponent(projectId)}/runs`, {
      method: "POST",
      body: JSON.stringify({
        ...(options.suffix !== undefined ? { suffix: options.suffix } : {}),
        ...(options.upload ? { upload: true } : {}),
        ...(options.transfer ? { transfer: true } : {}),
        ...(options.note ? { note: options.note } : {}),
      }),
    }),
  getTransferStatus: () =>
    request<TransferSettings>("/settings/transfer"),
  saveTransferSettings: (input: TransferSettingsInput) =>
    request<TransferSettings>("/settings/transfer", {
      method: "PUT",
      body: JSON.stringify(input),
    }),
  getRun: (runId: string) =>
    request<Run>(`/runs/${encodeURIComponent(runId)}`),
  cancelRun: (runId: string) =>
    request<{ ok: boolean }>(`/runs/${encodeURIComponent(runId)}/cancel`, {
      method: "POST",
    }),
  uploadRun: (runId: string) =>
    request<{ ok: boolean; key: string }>(
      `/runs/${encodeURIComponent(runId)}/upload`,
      { method: "POST" },
    ),
  getDingtalkSettings: () =>
    request<DingtalkSettings>("/settings/dingtalk"),
  saveDingtalkSettings: (input: DingtalkSettingsInput) =>
    request<DingtalkSettings>("/settings/dingtalk", {
      method: "PUT",
      body: JSON.stringify(input),
    }),
  testDingtalkSettings: (input: DingtalkSettingsInput) =>
    request<{ ok: boolean }>("/settings/dingtalk/test", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  getQiniuSettings: () => request<QiniuSettings>("/settings/qiniu"),
  saveQiniuSettings: (input: QiniuSettingsInput) =>
    request<QiniuSettings>("/settings/qiniu", {
      method: "PUT",
      body: JSON.stringify(input),
    }),
  listDirectories: (path?: string) =>
    request<DirectoryListing>(
      `/fs/directories${path ? `?path=${encodeURIComponent(path)}` : ""}`,
    ),
  createDirectory: (parent: string, name: string) =>
    request<DirectoryListing>("/fs/directories", {
      method: "POST",
      body: JSON.stringify({ parent, name }),
    }),
};

export function archiveUrl(runId: string): string {
  return `/api/runs/${encodeURIComponent(runId)}/archive`;
}
