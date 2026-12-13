'use strict';

const express = require('express');
const path = require('path');
const { requireAuth } = require('./auth');
const { buildRouter } = require('./routes');
const { startLogin, getStatus } = require('./authLogin');
const apiKey = require('./apiKey');

const app = express();
app.use(express.json({ limit: '20mb' })); // 允许 base64 文件上传体

// 登录网页（设备码引导，无需 Bearer）：打开即跳转云之家认证页
app.use(express.static(path.join(__dirname, '..', 'public')));
app.post('/login/start', (_req, res) => res.json(startLogin()));
app.get('/login/status', (_req, res) => res.json(getStatus()));

// API 访问密钥：登录后在网页点击生成，写入持久卷文件并即时生效（仅回环暴露）
app.get('/config/api-key', (_req, res) => {
  const cur = apiKey.getCurrentKey();
  res.json({ set: !!cur, masked: apiKey.mask(cur), file: apiKey.KEY_FILE });
});
app.post('/config/api-key/generate', (_req, res) => {
  const key = apiKey.generateKey();
  res.json({ key, file: apiKey.KEY_FILE });
});

// 健康检查（无需鉴权，供 docker healthcheck / 负载均衡探活）
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'yunzhijia-api' });
});

// 所有 /v1 类型化端点需 Bearer 鉴权
app.use('/v1', requireAuth, buildRouter());

// 404 兜底
app.use((req, res) => {
  res.status(404).json({ error: { type: 'not_found', message: `no route: ${req.method} ${req.path}` } });
});

// 错误兜底
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  res.status(err.status || 500).json({ error: { type: 'server_error', message: err.message } });
});

const port = Number(process.env.PORT || 8787);
app.listen(port, () => {
  const cur = apiKey.getCurrentKey();
  // eslint-disable-next-line no-console
  console.log(`[yunzhijia-api] listening on :${port}`);
  // eslint-disable-next-line no-console
  console.log(
    cur
      ? `[yunzhijia-api] API key active (${apiKey.mask()}), file: ${apiKey.KEY_FILE}`
      : `[yunzhijia-api] API key NOT set — 在登录页生成或设置 YZJ_API_KEY`
  );
});
