# V1.1 云端部署（v11.sqxzm.cn）

## 架构

```
浏览器 ─ https://v11.sqxzm.cn
          │
          ▼
   Nginx（服务器上已有的 deploy-nginx-1 容器，443）
     ├── /api/* 与 /  → proxy_pass http://v11-api:3001
     │                  （v11-api 是本项目的容器，服务名 v11-api 不与
     │                    strawberry 的 api 撞名）
     └── 其它域名（sqxzm.cn）→ 现有小程序，配置一字未动

   v11-api 容器（compose 项目名 v11）
     ├── 前端静态产物 /app/dist（Vite 构建）
     ├── 后端 Express server/dist（Node 20）
     └── SQLite 运行时库 → bind mount 到 /opt/yuanxingtu/server/data
```

## 与服务器上其它项目的隔离

| 维度 | V1.1 | 现有小程序（strawberry） |
|---|---|---|
| compose 项目名 | `v11` | `deploy` |
| 目录 | `/opt/yuanxingtu` | `/opt/strawberry` |
| 容器 | `v11-v11-api-1` | `deploy-api-1` 等 |
| 网络 | `v11_default` + 共享 `deploy_default` | `deploy_default` |
| 数据库 | SQLite 文件 | 自己的 mysql 容器 |

`docker compose` 按项目名隔离，`up -d`/`build` 只作用于当前目录的 compose 文件。
部署脚本 `deploy-v11.sh` 只在 `/opt/yuanxingtu/deploy` 里执行 docker compose，
**不会碰** `/opt/strawberry/deploy` 的任何东西。

## 日常更新：本地改完 → 一条命令上线

```bash
git add -A && git commit -m "..."     # 提交
git push prod <当前分支>              # 推送到云端 → 自动部署
```

推送触发服务器 `/srv/yuanxingtu.git` 的 post-receive 钩子 →
`deploy/deploy-v11.sh` → 检出该提交的代码 → 备份运行时库 →
`docker compose build v11-api` → `docker compose up -d v11-api` → 健康检查。

**构建失败会直接中止**，线上继续跑旧容器（不会变成半残状态）。

远程地址：`ssh://ubuntu@82.156.206.194/srv/yuanxingtu.git`

## 服务器上的关键位置

| 内容 | 路径 |
|---|---|
| 裸仓库（push 目标） | `/srv/yuanxingtu.git` |
| 部署日志 | `/opt/yuanxingtu/deploy/deploy.log` |
| 自愈守护日志 | `/opt/yuanxingtu/deploy/watchdog.log` |
| 工作目录（代码检出） | `/opt/yuanxingtu` |
| 运行时库 | `/opt/yuanxingtu/server/data/yuanxingtu.db` |
| 运行时库备份（保留 7 份） | `/opt/yuanxingtu/server/data/.bak/` |
| 容器日志 | `docker logs v11-v11-api-1` |

## 排错

```bash
# 健康检查
curl https://v11.sqxzm.cn/api/health

# 后端日志
docker logs -f v11-v11-api-1

# 部署日志
tail -50 /opt/yuanxingtu/deploy/deploy.log

# 自愈守护日志
tail -20 /opt/yuanxingtu/deploy/watchdog.log

# 手工触发一次部署（不推送也能用）
/opt/yuanxingtu/deploy/deploy-v11.sh <commit-sha>
```

## 注意事项

1. **证书自动续期**：v11 的证书和现有小程序共用 certbot 容器的 certs 卷，
   certbot 容器每 12 小时 `certbot renew` 会一并续期 v11 的证书，无需额外配置。
2. **端口写死**：后端端口在 `server/src/index.ts` 硬编码 3001（不读 `PORT` 环境变量），
   nginx 的 `proxy_pass` 必须写 3001，改代码端口时要同步改这里。
3. **`server/data/*.db` 不入库**：运行时库与基线库都被 `.gitignore` 排除，
   `git checkout -f` 不会覆盖云端数据库；部署脚本额外做一份 `.bak` 备份。
4. **`deploy/.env` 不入库**（`.env` 已在 `.gitignore`）：里面是 JWT_SECRET，
   服务器上单独维护，密钥固定 → 后端重启后旧 token 仍然有效。
5. **AI-09 病虫害图像识别在云端不可用**：模型文件 0 字节（从未训练），
   且 onnxruntime-node 的原生二进制在境内下载不到。其它 AI 功能正常。
6. **小程序发版会冲掉 v11 的 nginx 块（已用自愈守护兜底）**：
   v11 的 80/443 server 块是追加在 `/opt/strawberry/deploy/nginx.conf` 模板里的。
   但 strawberry 每次 `git push` 部署都会 `git checkout -f master` 还原该模板
   （git 跟踪的文件），并 `docker compose up -d --force-recreate nginx` 重建容器
   → 容器内渲染结果一并丢失。2026-12-21 16:49 实测发生过一次。
   兜底：systemd timer `yuanxingtu-v11-nginx-watchdog.timer` 每 15 秒检查一次
   （脚本 `deploy/nginx-v11-watchdog.sh`），发现模板/渲染结果缺 v11 块就重新追加
   + 渲染 + `nginx -s reload`（不重启容器）。
   安装命令（服务器上）：
   ```bash
   sudo install -m 644 deploy/systemd/*.service deploy/systemd/*.timer /etc/systemd/system/
   sudo systemctl daemon-reload && sudo systemctl enable --now yuanxingtu-v11-nginx-watchdog.timer
   ```
