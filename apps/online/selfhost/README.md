# 在自己的设备上运行工作台

自托管版使用同一套登录页、权限检查和业务界面。SQLite 保存账号、会话、台账、操作记录和附件。适合在一台有持久磁盘的设备上运行一个服务进程。初始化会创建空工作台和一个待激活的管理员账号，原站和离线版的数据都不会被读入。

## 首次启动

使用 Node.js 24。在仓库的 `apps/online` 目录中运行。若使用单独导出的程序压缩包，进入解压后包含 `build.mjs` 的目录即可。

```sh
node build.mjs
node selfhost/cli.mjs init
node selfhost/cli.mjs start
```

1. 在运行服务的设备上，打开初始化命令打印的 `activate.txt` 文件。把里面的一次性链接复制到同一台电脑的浏览器中。请勿转发或截图。
2. 为 `admin` 设置至少 8 位的密码。链接有效期为 7 天，用过后即失效。激活成功会移除链接文件。
3. 以后从 [本机工作台](http://localhost:8787/) 登录。在「系统设置 → 员工管理」添加员工并分配权限。仅在可信设备上勾选 30 天免登录。
4. 按 Ctrl+C 停止服务。再次运行只需执行 `node selfhost/cli.mjs start`。更新程序后先重新构建。

初始化要求目标目录尚不存在，以免覆盖已有资料。初始数据目录默认为当前系统用户主目录中的 `.ys-work/service`。Windows 通常位于 `%USERPROFILE%\.ys-work\service`。请限制其他系统用户访问该目录。数据库和密钥都应留在服务器的私有存储中。

## 参数

通过环境变量设置。初始化、启动和备份时请使用同一数据目录和服务账号。

| 变量 | 默认值 | 用途 |
| --- | --- | --- |
| `YS_DATA_DIR` | `~/.ys-work/service` | 独立数据目录，建议使用仓库外的绝对路径 |
| `YS_PORT` | `8787` | 只监听 `127.0.0.1` 的端口 |
| `YS_ORIGIN` | `http://localhost:8787` | 浏览器访问地址。默认端口随 `YS_PORT` 变化，外网使用 HTTPS，不带路径或末尾斜杠 |

## 员工从其他设备访问

需要一台持续在线的服务器和指向它的 HTTPS 地址。运行服务前先配置 `YS_ORIGIN` 为实际对外地址，管理员激活时也使用该地址。客户端只访问 HTTPS 入口，SQLite 文件和本机服务端口都无需对外开放。

例如在同一服务器上用 Caddy 直接接收客户端的 HTTPS 请求。以下示例中的域名应替换为由你管理、已指向该服务器的主机名。

```caddyfile
work.example.com {
    reverse_proxy 127.0.0.1:8787 {
        header_up X-Forwarded-For {remote_host}
        header_up X-Forwarded-Proto https
    }
}
```

服务核对原始 Host、请求来源、HTTPS 标记和单个客户端 IP。反向代理应保留 Host 并覆盖外部传入的转发头。限制代理日志，避免记录请求正文、Cookie 和登录凭据。部署后先从外网确认未登录时访问 `/api/state` 返回 401，再验证账号权限和退出登录。

`ys-work-awl.pages.dev` 当前仅显示预留页。获得自有服务器地址后，可以让预留页跳转到服务器的 HTTPS 地址。跳转后浏览器将显示目标地址。此程序不会自动修改任何网址或发布设置。

## 备份与恢复

激活管理员后，在程序目录执行以下命令。把最后一个参数换成仓库以外、新建的私有备份路径，目录应由备份命令创建。

```sh
node selfhost/cli.mjs backup /private/backups/ys-work-001
```

备份会复制数据库、校验 SQLite 完整性，并从副本中清除登录会话。请将数据目录中的 `server.pepper` 另行妥善备份，丢失它会导致原有密码无法验证。备份数据库仍含实际资料，勿上传到 GitHub。

恢复时停止服务，保留原目录。把备份的 `workbench.sqlite` 和匹配的 `server.pepper` 放到另一个私有目录，将 `YS_DATA_DIR` 指向该目录，再用 `start` 启动。恢复后员工需要重新登录。请核对最新一笔业务记录和附件再切换正式访问地址。
