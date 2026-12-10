# Packforge

Packforge 是一个运行在本机的项目打包工作台。它负责保存多个打包项目配置，在打包前检查 Git 工作区与分支，执行项目的 `npm run build:<参数>`，再把打包目录整理成 ZIP 输出。

前端是 React + TypeScript + Vite + Tailwind CSS，后端是 Python + FastAPI + SQLite。服务只监听 `127.0.0.1`，不对外网开放。

## 主要功能

- 登录后才能操作；超级管理员可在「账号管理」中新增、编辑、禁用、删除账号并重置密码。
- 管理多个打包项目，支持目录选择器和本机文件夹新建。
- 打包前 Git 预检：
  - 项目根目录必须是 Git 仓库；
  - 工作区有未提交或未跟踪改动时中断；
  - 填写了目标分支且当前不在该分支时自动 `git checkout`，失败则中断；
  - 填写了分支时，切换后在构建前执行 `git pull --ff-only` 拉取最新代码，失败则中断；
  - 未填写分支时直接使用当前分支，且不执行拉取。
- 构建命令固定为 `npm run build:<打包参数>`，不允许执行任意脚本。
- 打包目录复制到输出目录后：
  - 可选把 Taro 文件夹内容合并为发布包内的 `taro`；
  - 可选择保留 `ax-config` 的哪些配置文件；
  - 生成 ZIP，输出目录只保留 ZIP，不保留同名文件夹。
- 文件名支持前缀、日期和可选后缀：
  - ZIP 文件名：直接打包 `前缀_YYMMDD.zip`；带后缀打包 `前缀_后缀_YYMMDD.zip`；
  - 已存在同名 ZIP 时依次追加 `_1`、`_2`（只影响 ZIP 文件名）；
  - ZIP 内部顶层文件夹名默认与打包目录同名，可在「解压文件夹名」中自定义。
- 同一时间只允许一个打包任务运行；其他项目的打包按钮会置灰。
- 左侧只给正在运行的项目显示绿点；任务结束后不再显示状态点。
- 运行日志实时刷新，保留运行历史，可下载历史 ZIP。
- 打包成功后可一键上传 ZIP 到七牛云，并在控制台底部显示可复制的七牛云地址。
- 打包成功后也可勾选「上传文件中转」，把 ZIP 经 SSH 写入文件中转站（FastDFS 存储），拿到 `http://<中转站>/group1/M00/...` 直链。
- 可配置钉钉群机器人通知：全局开关，打包成功或失败都会推送结果。
- 页面右上角可停止或重启服务，均需二次确认。
- 切换项目保持当前 tab，刷新页面后仍停留在上次的 tab。
- 新建项目时会带入当前/最近项目的项目根目录和输出目录，仍可修改。

## 技术栈

| 层 | 技术 |
| --- | --- |
| 前端 | React 19、TypeScript 7、Vite 8、Tailwind CSS 4、lucide-react |
| 字体 | Great Vibes（本地打包，用于品牌字样） |
| 后端 | Python 3.13+（本机使用 3.15）、FastAPI、uvicorn、Python 标准库 `sqlite3` |
| 数据 | SQLite（`data/packforge.db`） |
| 打包 | `npm run build:<参数>`、Python `zipfile` / `shutil` |

## 目录结构

```text
backend/                 FastAPI 路由、SQLite 数据层、打包执行器
  main.py                API、静态托管、本地访问保护
  runner.py              Git 预检、构建、复制、config 整理、压缩
  db.py                  数据库结构与迁移
  service_control.py     停止/重启服务
src/                     React 界面
  components/            侧栏、配置、控制台、运行记录、弹窗
  lib/projectForm.ts     表单规范化与校验
shared/types.ts          前后端共享类型
scripts/
  api.py                 开发/普通启动入口
  desktop_launcher.py    生产启动器（可由 pythonw 隐藏运行）
  restart_helper.py      页面重启服务的辅助进程
  make_icon.py           由官方 HTML5 徽标生成 favicon 与 ico
  assets/                官方 HTML5 徽标源文件（SVG + 512 PNG）
public/                  favicon、桌面图标
data/                    SQLite 数据（不提交）
logs/                    启动与重启日志（不提交）
dist/                    前端构建产物（不提交）
install-packforge.bat    Windows 后台一键安装脚本
start-packforge.bat      Windows 一键启动脚本
requirements.txt        Python 依赖
package.json            Node 依赖与脚本
```

## 环境要求

- Windows 10/11（使用了 `pythonw`、`.bat` 和 Windows 图标）。
- Node.js 与 npm；使用 PATH 中的 `node`/`npm` 即可。
- Python 3.10+（已在 3.15 上验证），建议使用项目内 `.venv`。
- Git；如果填写了目标分支，请确保该分支在本地存在。
- 目标项目需要有自己的 `build:<参数>` npm 脚本。

Packforge 直接使用系统 PATH 中的 `node`/`npm` 执行目标项目和前端的构建，不再切换或固定 Node 版本。

## 安装

### 后台一键安装（Python）

双击 `install-packforge.bat`，或在项目根目录执行：

```powershell
install-packforge.bat
```

脚本只负责后台：

1. 检查 Python 版本（3.10+，推荐 3.13）；
2. 创建或复用 `.venv`；
3. 安装 `requirements.txt` 中的 Python 依赖。

脚本不会安装 Node 依赖、不会构建前端，也不会启动服务。需要联网下载 Python 依赖。

### 前端安装与构建

前端的依赖安装和构建请自行执行：

```powershell
npm install
npm run build
```

打包目标项目时仍需要 Node/npm（执行 `npm run build:<参数>`）和 Git。

### 手动安装后台（等价）

```powershell
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
```

## 开发模式

一次启动前后端：

```powershell
npm run dev
```

- Vite：http://127.0.0.1:5173
- API：http://127.0.0.1:4310
- Vite 会把 `/api` 代理到 4310。

也可以分开启动：

```powershell
npm run dev:server   # Python 后端，带 --reload
npm run dev:web      # Vite
```

注意：带 `--reload` 的开发后端没有安装进程内停止处理器，页面上的停止/重启服务按钮可能返回 503。需要测试这两个按钮时，用下面的无 reload 启动方式：

```powershell
npm run start        # Python 后端，无 reload，支持停止/重启
npm run dev:web      # 另开终端启动 Vite
```

## 生产模式与一键启动

先构建前端：

```powershell
npm run build
```

然后任选一种方式启动后台：

1. 双击 `start-packforge.bat`（会显示一个控制台窗口，并在缺少 `dist` 时尝试构建）。
2. 隐藏窗口使用 `pythonw`：

```powershell
.venv\Scripts\pythonw.exe scripts\desktop_launcher.py
```

服务启动后访问 http://127.0.0.1:4310/。Python 后台会同时托管 `dist` 和 API。

如需在桌面创建隐藏启动的快捷方式，可在项目根目录执行：

```powershell
$root = (Get-Location).Path
$ws = New-Object -ComObject WScript.Shell
$sc = $ws.CreateShortcut("$env:USERPROFILE\Desktop\Build.lnk")
$sc.TargetPath = "$root\.venv\Scripts\pythonw.exe"
$sc.Arguments = '"' + "$root\scripts\desktop_launcher.py" + '"'
$sc.WorkingDirectory = $root
$sc.IconLocation = "$root\public\build.ico,0"
$sc.Save()
```

桌面快捷方式使用 `public/build.ico`。图标取自 W3C 官方 HTML5 盾牌徽标（<https://www.w3.org/html/logo/>，CC-BY-3.0），源文件保存在 `scripts/assets/`：`HTML5_Badge.svg` 直接作为网页 `favicon.svg`，`HTML5_Badge_512.png` 由 `python scripts/make_icon.py` 生成 ico（16/24/32/48/64/128/256，需临时安装 Pillow）。替换 ico 后若图标未更新，可执行 `ie4uinit.exe -show` 刷新图标缓存，或在快捷方式属性里重新选择一次图标。

启动日志写入 `logs/launcher.log`，页面重启服务的日志写入 `logs/restart.log`。

### 局域网访问

后台默认监听 `0.0.0.0`，同一局域网内的其他电脑可用 `http://<本机局域网IP>:4310/` 访问（启动日志会打印实际地址）。开发模式（Vite 5173）也已开启局域网监听。

- 首次启动时 Windows 防火墙会弹窗询问，需要允许「专用网络」；也可手动放行 TCP 4310。
- 所有接口都需要登录会话，请避免使用弱密码；如只想本机使用，可设置环境变量 `PACKFORGE_HOST=127.0.0.1` 恢复为仅本机监听。

## 使用流程

首次打开需要登录。系统首次启动会自动创建超级管理员账号，用户名与初始密码分别取自 `.env` 中的 `PACKFORGE_ADMIN_USERNAME`、`PACKFORGE_ADMIN_PASSWORD`（复制 `.env.example` 为 `.env` 后填写，`.env` 不会提交到代码库）；未配置的部分会自动生成并打印到启动日志。登录后请在「账号管理」中修改密码并按需新增普通账号。

### 1. 配置项目

| 字段 | 说明 |
| --- | --- |
| 项目名称 | 仅用于界面展示。 |
| 项目根目录 | 目标 Git 项目根目录，通过目录选择器选择。 |
| 打包目录 | 构建产物目录，如 `dist`；相对于项目根目录或绝对路径。 |
| ZIP 输出目录 | 最终 ZIP 的放置目录，通过目录选择器选择。 |
| Taro 文件目录 | 可选。文件夹内容会复制到发布包的 `taro` 下。 |
| 解压文件夹名 | 可选，ZIP 解压后的顶层文件夹名称；留空则与打包目录同名（如 `dist`）。 |
| 打包文件名前缀 | 必填，例如 `dist_for_client`。 |
| 保留 config | `所有` / `仅默认` / `仅默认和城建发`。 |
| Git 分支 | 可选；填写后在打包前切换到该分支并拉取最新代码，留空则使用当前分支。 |
| 打包参数 | 对应 `npm run build:<参数>`，例如 `client`。 |

`保留 config` 的策略：

- `所有`：不删除 `ax-config` 中的文件。
- `仅默认`：只保留 `config.js`。
- `仅默认和城建发`：保留 `config.js`、`config_cjf.js`、`config_cjf_cloud.js`。

策略只作用于输出副本；原始打包目录不会被修改。

### 2. 开始打包

页面左上角只有一个「开始打包」按钮，点击后弹窗里填三个**全部可选**的字段：

- **上传七牛云**（勾选框）：打包成功后自动上传，默认勾选（需先在「上传设置 → 七牛云」中完成配置）。
- **上传文件中转**（勾选框）：打包成功后把 ZIP 经 SSH 写入文件中转站，**默认不勾选**。
- **后缀**：拼在 ZIP 文件名里，会带入上次提交的后缀；清空后下次弹窗同样为空（清空也会被记住）。
- **备注**：仅用于标记本次运行，显示在右侧运行记录里。

全部留空直接确认，就是不带后缀、不传云端的普通打包。两个上传可以同时勾选：先传七牛，再传中转；任一失败都会把本次任务标记为失败（ZIP 仍可下载）。

ZIP 名称示例（日期为当天 `YYMMDD`）：

```text
dist_for_client_261023.zip
dist_for_client_test_261023.zip
dist_for_client_test_261023_1.zip
```

ZIP 内部顶层文件夹默认与打包目录同名（如 `dist`），可通过「解压文件夹名」自定义，解压后得到该文件夹。打包目录的原始 `dist` 不会被删除或重命名；下载按钮读取的是本次运行生成并保存在输出目录的 ZIP。

### 3. 运行状态

- 同一时间只允许一个打包任务；运行中所有项目的打包按钮置灰。
- 构建阶段可点击工具栏的红色「中止」按钮终止任务：构建进程树会被强制结束，任务标记为失败（原因「任务已被手动中止」），并按配置发送通知。
- 左侧正在运行的项目头像显示绿点；结束后绿点消失。
- 右上角停止服务后页面会显示已停止提示，需要重新双击桌面 Build（或运行启动脚本）；重启服务会在运行中恢复并自动刷新页面。

### 4. 上传到七牛云

1. 点击右上角的「上传设置」，在「七牛云」页签填写 AccessKey、SecretKey、Bucket、访问域名（如 `cdn.example.com`）和存储目录（如 `packages/dist`，留空为 Bucket 根目录），保存后配置存放在本机 SQLite 中。
2. 访问地址为 `访问域名/存储目录/ZIP文件名`，需要把该域名绑定到对应 Bucket。
3. 上传方式：「开始打包」弹窗里勾选「上传七牛云」，打包成功后自动上传（默认勾选，需先完成七牛云配置）。
4. 勾选自带上传时，任务只有在「打包 + 上传」都完成后才算成功，计时包含上传耗时；上传失败会把本次任务标记为失败（ZIP 仍可下载）。
5. 上传进度显示在控制台底部，开始、完成或失败原因写入运行日志。
6. 控制台标题栏只保留一个按钮：已上传时点击复制七牛云地址，未上传时点击下载 ZIP；运行记录中的每条记录同样按此规则显示复制或下载按钮。

## 文件中转

「开始打包」弹窗里的「上传文件中转」会把生成的 ZIP 经 SSH 写入文件中转站，得到可对外访问的直链（形如 `http://47.98.199.139:18088/group1/M00/00/00/xxx.zip`），实现与 `E:\web-build\file-transfer-page` 一致：

- 配置直接复用该目录的 `.env`：`SSH_HOST`、`SSH_PORT`、`SSH_USERNAME`、`REMOTE_DIRECTORY`、`PUBLIC_URL_BASE`、`MAX_FILE_SIZE_MB`；可用环境变量 `PACKFORGE_TRANSFER_ENV` 指向别的配置文件。
- 在右上角「上传设置 → 文件中转」页填写 SSH 密码和 sudo 密码，密码用 Windows DPAPI 按当前用户加密后存入本机 SQLite 的 `settings` 表（`transfer_ssh_password` / `transfer_sudo_password`），接口只返回「是否已保存」；也兼容该 `.env` 里的 `SSH_PASSWORD` / `SUDO_PASSWORD`。
- 上传流程：SFTP 传到 `/tmp` → `sudo install` 写入 `REMOTE_DIRECTORY`；FastDFS 网关要求文件名（含扩展名）至少 34 个字符，不足时用随机字符补位，同名冲突也用随机字符去重；随机串以下划线开头（如 `client_test_261210_2f_0f75eb5e.zip`），不追加时间戳，本地 ZIP 名不受影响 → 临时文件清理。
- 缺配置或凭据时，弹窗里的勾选框置灰并给出原因；上传失败会把本次任务标记为失败。

## 账号与登录

- 所有操作需要先登录；未登录时页面只显示登录入口。
- 侧边栏左下角显示当前账号，并提供「退出登录」。
- 超级管理员在侧边栏左下角可见「账号管理」入口：
  - 新增账号、编辑用户名、禁用/启用、删除账号；
  - 重置任意账号的密码；重置自己的密码需要先输入原密码；
  - 超级管理员账号本身不可改名、禁用或删除。
- 账号被禁用或删除后，其已登录会话立即失效。
- 登录会话保存在 HttpOnly Cookie 中，有效期 7 天；密码使用 PBKDF2 哈希存储。

## 钉钉通知

- 点击右上角「钉钉通知」，填写群机器人 Webhook 地址；如机器人启用了「加签」，再填写加签密钥（以 `SEC` 开头，不是 Webhook 地址）。
- 弹窗内提供「发送测试」按钮，可先用当前填写的地址和密钥验证是否能收到消息；上传设置弹窗的七牛云页签左下角也有一个纯图标的测试按钮，用**已保存**的钉钉配置发送。
- 全局开关：启用后，开始构建与构建结束（成功或失败）都会推送一条 Markdown 消息（本地构建同样推送），标题固定为「前端构建」并以蓝色显示，消息内含项目与状态；状态按结果着色（开始黑色、成功绿色、失败红色）；关闭后不推送。
- 标题固定为蓝色的「前端构建」，纯文字。钉钉 Markdown 的 `![]()` 图片会被强制渲染成独立的块级元素，HTML `<img>` 会被过滤，因此正文里不放图标；`markdown.title` 字段本身也是纯文本，不渲染任何语法。
- 消息包含：项目名、状态、备注（仅当本次运行填写了备注，紧跟在状态后面）、耗时、失败原因、ZIP 文件名；已上传七牛时附带七牛地址，勾选了文件中转时在下方再附带「文件中转：<直链>」，没勾选不显示该行。
- 推送失败不影响打包结果，原因会记录在运行日志中。

## 数据与日志

- `data/packforge.db`：项目配置、运行记录、日志、七牛云与钉钉配置、账号与会话。首次启动自动创建。
- `logs/launcher.log`：生产启动器日志。
- `logs/restart.log`：页面重启服务的日志。
- 输出 ZIP 在项目配置的 ZIP 输出目录，不在本仓库中。

这些目录和文件都已在 `.gitignore` 中排除，不会提交本机数据和构建产物。

## 环境变量

以下变量可以写在项目根目录的 `.env` 里（参考 `.env.example`，该文件不会提交），也可以直接设置系统环境变量；已存在的系统环境变量优先。

| 变量 | 作用 |
| --- | --- |
| `PORT` | 后台端口，默认 `4310`。 |
| `PACKFORGE_HOST` | 监听地址，默认 `0.0.0.0`（允许局域网访问）；设为 `127.0.0.1` 仅本机可用。 |
| `PACKFORGE_ADMIN_USERNAME` | 首次启动创建超级管理员时使用的用户名；留空则自动生成并打印到启动日志。 |
| `PACKFORGE_ADMIN_PASSWORD` | 首次启动创建超级管理员时使用的初始密码；留空则自动生成随机密码并打印到启动日志。 |
| `PACKFORGE_DATA_DIR` | 数据目录，默认 `data/`。 |
| `PACKFORGE_DB` | SQLite 文件路径，默认 `data/packforge.db`。 |
| `PACKFORGE_CLIENT_DIST` | 前端静态文件目录，默认 `dist/`。 |
| `PACKFORGE_TRANSFER_ENV` | 文件中转站的配置文件路径，默认 `E:\web-build\file-transfer-page\.env`。 |
| `PACKFORGE_API_TARGET` | Vite 开发代理目标，默认 `http://127.0.0.1:4310`。 |
| `PACKFORGE_NO_BROWSER` | 启动器设为 `1` 时不自动打开浏览器。 |

## API 概览

所有接口位于 `/api`。除 GET 外，写操作和 `/api/fs` 请求需要携带请求头：

```http
X-Packforge-Client: web
```

| 方法与路径 | 用途 |
| --- | --- |
| `POST /api/auth/login` | 登录，成功后写入会话 Cookie。 |
| `POST /api/auth/logout` | 退出登录。 |
| `GET /api/auth/me` | 当前登录账号。 |
| `GET/POST /api/users` | 账号列表 / 新增账号（仅超管）。 |
| `PUT/DELETE /api/users/{id}` | 编辑、禁用或删除账号（仅超管）。 |
| `POST /api/users/{id}/password` | 重置密码（仅超管，重置自己需原密码）。 |
| `GET /api/health` | 健康检查，返回进程 ID。 |
| `GET/POST /api/projects` | 项目列表 / 新建项目。 |
| `GET/PUT/DELETE /api/projects/{id}` | 查询、更新、删除项目。 |
| `GET/POST /api/projects/{id}/runs` | 运行记录 / 开始打包；请求体可传 `{ "suffix": "..." }`。 |
| `GET /api/runs/{id}` | 运行详情与日志。 |
| `GET /api/runs/{id}/archive` | 下载该次运行的 ZIP。 |
| `POST /api/runs/{id}/upload` | 上传该次运行的 ZIP 到七牛云。 |
| `POST /api/runs/{id}/cancel` | 中止正在运行的构建任务。 |
| `GET/PUT /api/settings/qiniu` | 读取 / 保存七牛云配置（SecretKey 加密存储、不回传）。 |
| `GET/PUT /api/settings/dingtalk` | 读取 / 保存钉钉通知配置（加签密钥加密存储、不回传）。 |
| `GET/POST /api/fs/directories` | 浏览/创建本机文件夹。 |
| `POST /api/service/stop` | 停止后台（无运行任务时）。 |
| `POST /api/service/restart` | 重启后台并自动刷新页面。 |

## 安全说明

- 默认监听 `0.0.0.0` 以支持局域网访问；Host 白名单只接受 localhost、本机名与私有网段地址，公网域名/地址会被拒绝。可用 `PACKFORGE_HOST=127.0.0.1` 恢复仅本机监听。
- 除登录与健康检查外的所有接口都需要有效登录会话。
- 写操作要求 `X-Packforge-Client: web` 请求头；未启用 CORS。
- SQLite 数据库和运行日志只保存在本机。
- 七牛云 SecretKey、钉钉加签密钥、文件中转的 SSH/sudo 密码都用 Windows DPAPI 按当前用户加密后存入本机 SQLite（密文带 `dpapi:` 前缀，启动时自动把旧的明文值迁移成密文）；读取配置的接口只返回「是否已保存」，不回传明文。
- 目标项目必须通过 Git 预检才会执行构建。

## 已知限制

- 当前主要面向 Windows。
- 同一时间全局只允许一个打包任务。
- 目标项目工作区必须是干净的；未跟踪文件也会被视为未提交改动。
- 停止服务后网页无法自行重启后台，需要桌面 Build 快捷方式或启动脚本。
- 前端 `dist` 不在 Git 中，克隆后需要先执行 `npm run build`。
