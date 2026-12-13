'use strict';

/**
 * Bearer Token 认证中间件（fail-closed）。
 * - 当前密钥来自 apiKey 模块（网页生成写入的文件优先，其次环境变量 YZJ_API_KEY）。
 * - 无任何密钥且未显式 YZJ_ALLOW_NO_AUTH=1 时，拒绝所有 /v1 请求。
 * - 有密钥时要求 Authorization: Bearer <key>。
 */

const { getCurrentKey } = require('./apiKey');

function requireAuth(req, res, next) {
  const key = getCurrentKey();
  const allowNoAuth = process.env.YZJ_ALLOW_NO_AUTH === '1';

  if (!key) {
    if (allowNoAuth) return next();
    return res.status(503).json({
      error: {
        type: 'config_error',
        message: '服务端未配置 API 访问密钥，且未开启 YZJ_ALLOW_NO_AUTH',
        hint: '在登录页点击「生成密钥」，或设置环境变量 YZJ_API_KEY；仅本地调试可设 YZJ_ALLOW_NO_AUTH=1',
      },
    });
  }

  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token || token !== key) {
    return res.status(401).json({
      error: {
        type: 'unauthorized',
        message: '缺少或错误的 Bearer Token',
        hint: '请求头需为 Authorization: Bearer <API 访问密钥>（在登录页生成）',
      },
    });
  }
  return next();
}

module.exports = { requireAuth };
