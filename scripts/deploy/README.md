# Plane 多目标远程部署与运维脚本

参考 GameNexus 项目的目标配置方式，所有脚本均支持通过 `-Target <Key>` 指定目标机、`-Target 115,118` 多选、`-Target all` 全部执行，或不带参数进入交互式目标选择菜单。

## 目录结构

- 项目根目录快捷入口：
  - `deploy.cmd`：一键部署（调用 `scripts\deploy\deploy.ps1`）
  - `start.cmd`：远程启动（调用 `scripts\deploy\start.ps1`）
  - `stop.cmd`：远程停止（调用 `scripts\deploy\stop.ps1`）
- `scripts\deploy\`：
  - `targets.ps1`：目标主机配置表（新增主机直接在此添加一项，支持 `windows-docker` 和 `linux-docker`）
  - `deploy.ps1`：打包、上传、构建镜像、更新并启动服务栈、健康检查
  - `start.ps1` / `stop.ps1`：远程启动 / 停止服务栈
  - `install-autostart.ps1` / `uninstall-autostart.ps1`：安装 / 取消开机自启（Windows 用 `AtStartup + S4U` 计划任务，Linux 用 `systemd` 服务）
  - `boot-start.ps1`：Windows 目标机开机自启执行脚本
  - `docker-compose.yml` / `Caddyfile.web` / `Caddyfile.admin`：远端编排与内网前端 Caddy 配置
  - `common.ps1`：公共目标选择、SSH/SCP、Docker 与健康检查工具函数

## 常用命令（在项目根目录执行）

```powershell
# 查看所有已配置目标
.\deploy.cmd -ListTargets

# 交互选择目标并全量部署
.\deploy.cmd

# 指定目标 115 全量部署
.\deploy.cmd -Target 115

# 指定目标 115 仅增量构建 web 和 api（跳过拉取基础镜像）
.\deploy.cmd -Target 115 -Services web,api -SkipPullInfra

# 预览部署计划（不做实际变更）
.\deploy.cmd -Target 115 -DryRun

# 仅同步配置并重启（不重新构建镜像）
.\deploy.cmd -Target 115 -SkipBuild

# 启动 / 停止指定目标（不传 -Target 同样支持交互选择）
.\start.cmd -Target 115
.\stop.cmd -Target 115
.\stop.cmd -Target 115 -StopDockerDesktop

# 安装 / 取消开机自启
.\scripts\deploy\install-autostart.ps1 -Target 115 -TestNow
.\scripts\deploy\uninstall-autostart.ps1 -Target 115
```

## 新增目标机器

编辑 `scripts\deploy\targets.ps1`，在 `$script:Targets` 数组中新增一个配置块（内含 Linux 目标 `118` 注释示例），即可直接通过 `-Target <Key>` 或交互菜单操作。
