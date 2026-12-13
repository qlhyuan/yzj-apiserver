# 云之家 API sidecar：内装 @yunzhijia/cli，对外暴露类型化 HTTP 端点
FROM node:20-slim

# yzj-cli 的 npm 包只是引导器，首次运行会用 curl 下载 .pak 本体并解压：
# slim 镜像缺 curl/unzip，缺之分别报 spawnSync curl ENOENT、无法解压 .pak
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl unzip tar \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# 预装 CLI（全局，进 PATH，供 spawn 调用）
RUN npm install -g @yunzhijia/cli

# 依赖（仅生产）
COPY package.json ./
RUN npm install --omit=dev

# 应用代码
COPY src ./src
COPY public ./public

ENV PORT=8787
EXPOSE 8787

# 预创建 CLI 目录并赋予 node 所有权：命名卷首次初始化会继承此属主，
# 避免挂卷后 root 属主导致 node 用户无法写入登录态与 api-key
RUN mkdir -p /home/node/.yzj-cli && chown -R node:node /home/node/.yzj-cli

# 以非 root 运行；登录态位于 /home/node/.yzj-cli（由 compose 挂卷持久化）
USER node

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8787)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "src/index.js"]
