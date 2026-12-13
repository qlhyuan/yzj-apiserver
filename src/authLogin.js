'use strict';

/**
 * 设备码登录会话管理（单例）。
 * 启动 `yzj-cli auth login --device`，从 stderr 解析认证页 URL 与授权码，
 * 供网页跳转/展示；进程退出码 0 视为登录成功。
 */

const { spawn } = require('child_process');
const { entry } = require('./cli');

// 认证页必然在云之家域名下；用域名白名单 + 文件后缀排除，
// 避免误抓 .pak 下载地址或报错文案里的示例 URL（如 http://your-proxy:port）
const DOWNLOAD_EXT_RE = /\.(pak|zip|tar|tgz|gz|bin|exe|dmg)(\?|$)/i;
function isAuthUrl(u) {
  if (!u || DOWNLOAD_EXT_RE.test(u)) return false;
  try {
    const host = new URL(u).hostname;
    return host === 'yunzhijia.com' || host.endsWith('.yunzhijia.com');
  } catch (_) {
    return false;
  }
}

const state = {
  running: false,
  loggedIn: false,
  url: null,
  code: null,
  lines: [],
  error: null,
  child: null,
};

function pushLine(text) {
  const clean = String(text).trim();
  if (!clean) return;
  state.lines.push(clean);
  if (state.lines.length > 200) state.lines.shift();
  // 解析认证页 URL（设备码流程打印在 stderr）；排除 CLI 自举的二进制下载地址
  if (!state.url) {
    const m = clean.match(/https?:\/\/[^\s]+/);
    if (m && isAuthUrl(m[0])) state.url = m[0];
  }
  // 解析授权码：优先 URL 内 code=，其次 “授权码：XXX”
  if (!state.code) {
    const fromUrl = (state.url || '').match(/[?&]code=([A-Za-z0-9]+)/);
    const fromText = clean.match(/授权码[：:]\s*([A-Za-z0-9]+)/);
    state.code = (fromUrl && fromUrl[1]) || (fromText && fromText[1]) || null;
  }
}

/** 启动一次设备码登录；若已有会话在跑则直接返回当前状态 */
function startLogin() {
  if (state.running) return getStatus();
  state.running = true;
  state.loggedIn = false;
  state.url = null;
  state.code = null;
  state.lines = [];
  state.error = null;

  const [cmd, base] = entry();
  const useShell = process.platform === 'win32' && cmd.endsWith('.cmd');
  const child = spawn(cmd, [...base, 'auth', 'login', '--device'], {
    shell: useShell,
    env: process.env,
  });
  state.child = child;

  child.stdout.on('data', (d) => pushLine(d));
  child.stderr.on('data', (d) => pushLine(d));
  child.on('error', (err) => {
    state.running = false;
    state.error = `无法启动 yzj-cli: ${err.message}`;
  });
  child.on('close', (code) => {
    state.running = false;
    state.child = null;
    if (code === 0) {
      state.loggedIn = true;
      state.error = null;
    } else {
      state.loggedIn = false;
      state.error = state.error || `登录进程退出码 ${code}`;
    }
  });

  return getStatus();
}

function getStatus() {
  return {
    running: state.running,
    loggedIn: state.loggedIn,
    url: state.url,
    code: state.code,
    error: state.error,
    lines: state.lines.slice(-20),
  };
}

module.exports = { startLogin, getStatus };
