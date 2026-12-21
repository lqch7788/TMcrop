#!/bin/sh
# 重新渲染 nginx 模板并热加载（在 deploy-nginx-1 容器内执行）
#
# 为什么不用官方镜像的 envsubst 入口脚本：compose 把 command 覆盖成了
# 自己的 nginx-entrypoint.sh，官方 /docker-entrypoint.sh 只在第一个参数是
# nginx 时才跑模板渲染，$1 不是 nginx → 模板永远不会被渲染。
# 这里手动做，和现有 entrypoint 的做法一致。
#
# 为什么只替换 CERT_DOMAIN：不能无参数直接 envsubst —— 那会把 nginx 配置里
# 的 $host、$request_uri 等内置变量也替换成空串。
set -e
envsubst '${CERT_DOMAIN}' < /etc/nginx/templates/default.conf.template > /etc/nginx/conf.d/default.conf
nginx -t
nginx -s reload
echo RELOAD_OK
