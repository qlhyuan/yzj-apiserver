'use strict';

/**
 * API 访问密钥（Bearer Token）管理。
 * - 密钥文件默认写入 CLI 登录态同目录 ~/.yzj-cli/api-key（容器内已挂卷持久化，重启不丢）。
 * - 生效优先级：密钥文件 > 环境变量 YZJ_API_KEY（避免遗留的占位 env 覆盖网页生成的密钥）。
 * - auth.js 每请求调用 getCurrentKey()，因此网页生成后即时生效，无需重启。
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const KEY_FILE =
  process.env.YZJ_API_KEY_FILE || path.join(os.homedir(), '.yzj-cli', 'api-key');

// 内存缓存：undefined=未加载, null=无密钥, string=当前密钥
let cache;

function readFromFile() {
  try {
    const v = fs.readFileSync(KEY_FILE, 'utf8').trim();
    return v || null;
  } catch (e) {
    return null; // 不存在或不可读都视为未设置
  }
}

/** 当前生效的密钥（文件优先，其次 env）；带内存缓存 */
function getCurrentKey() {
  if (cache !== undefined) return cache;
  cache = readFromFile() || process.env.YZJ_API_KEY || null;
  return cache;
}

function isSet() {
  return !!getCurrentKey();
}

/** 生成一个随机密钥，写入文件并更新运行时缓存/env，返回明文 */
function generateKey() {
  const key = 'yzj_' + crypto.randomBytes(24).toString('hex');
  fs.mkdirSync(path.dirname(KEY_FILE), { recursive: true });
  fs.writeFileSync(KEY_FILE, key, { encoding: 'utf8', mode: 0o600 });
  cache = key;
  process.env.YZJ_API_KEY = key; // 与运行环境保持同步
  return key;
}

/** 掩码显示：保留首尾各 4 位 */
function mask(key) {
  const k = key === undefined ? getCurrentKey() : key;
  if (!k) return null;
  if (k.length <= 8) return '••••';
  return k.slice(0, 4) + '••••••••' + k.slice(-4);
}

module.exports = { getCurrentKey, isSet, generateKey, mask, KEY_FILE };
