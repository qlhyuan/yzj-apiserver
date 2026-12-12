'use strict';

const express = require('express');
const path = require('path');
const { requireAuth } = require('./auth');
const { buildRouter } = require('./routes');
const { startLogin, getStatus } = require('./authLogin');

const app = express();
app.use(express.json({ limit: '20mb' })); // 允许 base64 文件上传体

// 登录网页（设备码引导，无需 Bearer）：打开即跳转云之家认证页
app.use(express.static(path.join(__dirname, '..', 'public')));
app.post('/login/start', (_req, res) => res.json(startLogin()));
app.get('/login/status', (_req, res) => res.json(getStatus()));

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
  // eslint-disable-next-line no-console
  console.log(`[yunzhijia-api] listening on :${port}`);
});
