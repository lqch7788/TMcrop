# 智慧种植管理系统 V1.1 —— 构建镜像（前端静态 + 后端 Node 同容器）
#
# 基础镜像选 bookworm-slim（glibc）而非 alpine：server 依赖 onnxruntime-node
# 是原生模块，只有 glibc 有官方预编译包，musl 会退化成源码编译而失败。
#
# 【为什么服务端 npm 用 --ignore-scripts】
# onnxruntime-node 的 postinstall 会去下载原生二进制（GitHub Release/CDN），
# 境内网络收到 302 重定向，脚本把非 200 一律当失败 → npm ci exit 1、构建崩。
# 该包在代码里是 require() + try/catch 按需加载（services/ai/imageId.ts），
# 缺二进制只在调用病虫害图像识别时抛明确错误，不影响启动；
# 且模型 server/models/pest_image.onnx 本身是 0 字节（从未训练），
# 该功能在开发环境同样不可用 → 跳过安装脚本不损失现有能力。
#
# 【为什么构建期要排除 src/routes/monitoring.ts】
# 该文件是死文件：全项目唯一引用在 routes/index.ts:54，是注释掉的
# （2026-07-21 起该路由未启用，线上跑的是 monitoringDevices.ts）。
# 但它 import 的 '../../services/performanceMonitor' 与 '../../middleware/circuitBreaker'
# 在仓库里只以 src 之外的遗留编译产物形式存在，干净环境里 tsc 报 TS2307、构建失败。
# 这里在构建期把该文件移出编译范围 —— 不改仓库，运行时也无任何模块引用它。
FROM node:20-bookworm-slim AS build
WORKDIR /app
ENV TZ=Asia/Shanghai

# npm 走腾讯云镜像（直连 registry.npmjs.org 实测 10s 只下 6.6MB，太慢）
COPY deploy/.npmrc /root/.npmrc

# ---------- 前端 ----------
COPY package.json package-lock.json ./
RUN npm ci
COPY .env.production index.html vite.config.ts tsconfig.json tsconfig.app.json \
    tsconfig.node.json tailwind.config.js postcss.config.js components.json ./
COPY public ./public
COPY src ./src
# VITE_DATA_MODE=api-only / VITE_API_BASE_URL=/api 来自 .env.production
RUN npm run build

# ---------- 后端 ----------
COPY server/package.json server/package-lock.json ./server/
RUN cd server && npm ci --ignore-scripts
COPY server/tsconfig.json ./server/tsconfig.json
COPY server/src ./server/src
COPY server/scripts ./server/scripts
COPY server/models ./server/models
RUN cd server && node -e "const fs=require('fs');const t=JSON.parse(fs.readFileSync('tsconfig.json','utf8'));t.exclude=[...(t.exclude||[]),'src/routes/monitoring.ts'];fs.writeFileSync('tsconfig.json',JSON.stringify(t,null,2))"
RUN cd server && npm run build

# ---------- 运行层 ----------
FROM node:20-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    TZ=Asia/Shanghai \
    FRONTEND_DIST=/app/dist
COPY deploy/.npmrc /root/.npmrc

COPY server/package.json server/package-lock.json ./server/
RUN cd server && npm ci --omit=dev --ignore-scripts && npm cache clean --force

COPY --from=build /app/server/dist          ./server/dist
COPY --from=build /app/server/node_modules  ./server/node_modules
COPY --from=build /app/dist                  ./dist
COPY server/models      ./server/models
# AI 路由从 src/services/ai/ 上溯 4 层取模型与上传目录：
# 编译产物在 dist/ 下与 src/ 同级，路径解析一致 →
# 模型要同时出现在 /app/models（server 的上级）与 /app/server/models（server 内）
COPY server/models      /app/models

# 运行时目录：SQLite(data)、日志、上传图片
RUN mkdir -p /app/server/data /app/server/logs /app/uploads/pest-images \
    && chown -R node:node /app/server/data /app/server/logs /app/uploads
USER node
EXPOSE 3001
CMD ["node", "server/dist/index.js"]
