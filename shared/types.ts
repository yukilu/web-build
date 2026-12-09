export type RunStatus = "running" | "success" | "failed";
export type UploadStatus = "uploading" | "success" | "failed";
export type ConfigMode = "all" | "default" | "defaultAndCjf";

export interface Project {
  id: string;
  name: string;
  projectDir: string;
  branch: string;
  buildParam: string;
  packageDir: string;
  outputDir: string;
  releaseName: string;
  releaseSuffix: string;
  innerFolder: string;
  extraDir: string;
  configMode: ConfigMode;
  createdAt: string;
  updatedAt: string;
}

export interface RunSummary {
  id: string;
  projectId: string;
  status: RunStatus;
  startedAt: string;
  finishedAt: string | null;
  exitCode: number | null;
  note: string;
  archiveName: string | null;
  archiveSize: number | null;
  error: string | null;
  uploadStatus?: UploadStatus | null;
  uploadUrl?: string | null;
  uploadedAt?: string | null;
  transferUrl?: string | null;
}

export interface Run extends RunSummary {
  log: string;
  compressProgress?: number | null;
  uploadError?: string | null;
  uploadProgress?: number | null;
  transferProgress?: number | null;
}

export interface QiniuSettings {
  configured: boolean;
  ak: string;
  bucket: string;
  domain: string;
  prefix: string;
  hasSk: boolean;
}

export interface DingtalkSettings {
  enabled: boolean;
  webhook: string;
  hasSecret: boolean;
}

export interface DingtalkSettingsInput {
  enabled: boolean;
  webhook: string;
  secret: string;
}

export interface TransferSettings {
  available: boolean;
  reason: string;
  host: string;
  port: string;
  username: string;
  remoteDirectory: string;
  publicUrlBase: string;
  hasSshPassword: boolean;
  hasSudoPassword: boolean;
}

export interface TransferSettingsInput {
  sshPassword: string;
  sudoPassword: string;
}

export interface QiniuSettingsInput {
  ak: string;
  sk: string;
  bucket: string;
  domain: string;
  prefix: string;
}

export interface ProjectSummary extends Project {
  lastRun: RunSummary | null;
}

export interface ProjectInput {
  name: string;
  projectDir: string;
  branch: string;
  buildParam: string;
  packageDir: string;
  outputDir: string;
  releaseName: string;
  releaseSuffix: string;
  innerFolder: string;
  extraDir: string;
  configMode: ConfigMode;
}

export interface HealthResponse {
  ok: boolean;
  service: string;
  version: string;
  pythonVersion: string;
  processId: number;
}

export interface SessionUser {
  id: string;
  username: string;
  isAdmin: boolean;
}

export interface AccountUser extends SessionUser {
  enabled: boolean;
  createdAt: string;
}

export interface DirectoryEntry {
  name: string;
  path: string;
}

export interface DirectoryListing {
  path: string;
  parent: string | null;
  directories: DirectoryEntry[];
  roots: DirectoryEntry[];
  home: string;
  workspace: string;
}
