#!/bin/bash
# v11 站点配置自愈守护（systemd timer 每 15 秒跑一次）
#
# 背景：v11.sqxzm.cn 的 server 块是追加在 strawberry 的 nginx 模板里的，
# 但 strawberry 每次 git push 部署都会 `git checkout -f master` 把模板还原
# （2026-12-21 16:49 实测发生过一次，v11 的 443 站点瞬间消失、回落到小程序证书），
# 并 `docker compose up -d --force-recreate nginx` 重建容器 → 容器内渲染结果也丢。
# 本脚本检测到缺失就重新追加 + 重新渲染 + reload，使 v11 不受小程序发版影响。
set -u
TPL=/opt/strawberry/deploy/nginx.conf
MARK=v11.sqxzm.cn
LOG=/opt/yuanxingtu/deploy/watchdog.log
need_reload=0

if ! grep -q "$MARK" "$TPL" 2>/dev/null; then
  cat /opt/yuanxingtu/deploy/nginx-v11-http.conf >> "$TPL" 2>/dev/null
  cat /opt/yuanxingtu/deploy/nginx-v11-https.conf >> "$TPL" 2>/dev/null
  echo "$(date '+%F %T') 模板被还原 → 已重新追加 v11 块" >> "$LOG"
  need_reload=1
fi

if ! docker exec deploy-nginx-1 grep -q "$MARK" /etc/nginx/conf.d/default.conf 2>/dev/null; then
  need_reload=1
fi

if [ "$need_reload" = 1 ]; then
  docker cp /opt/yuanxingtu/deploy/render-nginx.sh deploy-nginx-1:/tmp/render-nginx.sh >> "$LOG" 2>&1
  if docker exec deploy-nginx-1 sh /tmp/render-nginx.sh >> "$LOG" 2>&1; then
    echo "$(date '+%F %T') 已重新渲染并 reload" >> "$LOG"
  else
    echo "$(date '+%F %T') 渲染/reload 失败（下轮重试）" >> "$LOG"
  fi
fi
