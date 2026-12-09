'use strict';

/**
 * Bearer Token 认证中间件（fail-closed）。
 * - 未设置 YZJ_API_KEY 且未显式 YZJ_ALLOW_NO_AUTH=1 时，拒绝所有 /v1 请求。
 * - 设置后要求 Authorization: Bearer <YZJ_API_KEY>。
 */

function requireAuth(req, res, next) {
  const key = process.env.YZJ_API_KEY;
  const allowNoAuth = process.env.YZJ_ALLOW_NO_AUTH === '1';

  if (!key) {
    if (allowNoAuth) return next();
    return res.status(503).json({
      error: {
        type: 'config_error',
        message: '服务端未配置 YZJ_API_KEY，且未开启 YZJ_ALLOW_NO_AUTH',
        hint: '设置环境变量 YZJ_API_KEY 后重启；仅本地调试可设 YZJ_ALLOW_NO_AUTH=1',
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
        hint: '请求头需为 Authorization: Bearer <YZJ_API_KEY>',
      },
    });
  }
  return next();
}

module.exports = { requireAuth };
