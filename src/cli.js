'use strict';

/**
 * yzj-cli 执行器：跨平台 spawn @yunzhijia/cli，解析 JSON 信封，
 * 并把 CLI 退出码映射为 HTTP 状态码，供类型化路由复用。
 */

const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

/** 退出码 -> HTTP 状态码 */
const EXIT_TO_HTTP = {
  0: 200, // 成功
  1: 400, // API 业务错误
  2: 400, // 参数校验 / --jq 解析错误
  3: 401, // 认证 / 授权 / 配置错误
  4: 502, // 网络错误
  5: 500, // CLI 内部错误
  10: 409, // 需要 --yes 确认（未发起请求）
};

/** 定位 CLI 入口，返回 [command, baseArgs] */
function resolveEntry() {
  const custom = process.env.YZJ_CLI_PATH;
  if (custom) {
    if (custom.endsWith('.js')) return [process.execPath, [custom]];
    return [custom, []];
  }
  // 优先经全局 node_modules 定位 run.js，用当前 node 直接跑（无 shell，最稳）
  try {
    const { execSync } = require('child_process');
    const root = execSync('npm root -g', { encoding: 'utf8' }).trim();
    const runJs = path.join(root, '@yunzhijia', 'cli', 'scripts', 'run.js');
    if (fs.existsSync(runJs)) return [process.execPath, [runJs]];
  } catch (_) {
    /* 忽略，回退 PATH */
  }
  // 回退 PATH 中的 yzj-cli；Windows 用 .cmd + shell
  if (process.platform === 'win32') return ['yzj-cli.cmd', []];
  return ['yzj-cli', []];
}

let cachedEntry = null;
function entry() {
  if (!cachedEntry) cachedEntry = resolveEntry();
  return cachedEntry;
}

/**
 * 执行一条 yzj-cli 命令。
 * @param {string[]} commandArgs 子命令及参数数组（不含 --profile/--endpoint/--debug）
 * @param {{profile?:string, endpoint?:string, debug?:boolean}} [opts]
 * @returns {Promise<{status:number, ok:boolean, body:object}>}
 */
function execCli(commandArgs, opts = {}) {
  const profile = opts.profile || process.env.YZJ_PROFILE || 'default';
  const endpoint = opts.endpoint || process.env.YZJ_ENDPOINT || '';

  const args = [];
  if (profile && profile !== 'default') args.push('--profile', profile);
  if (endpoint) args.push('--endpoint', endpoint);
  if (opts.debug) args.push('--debug');
  args.push(...commandArgs);

  const [cmd, base] = entry();
  const useShell = process.platform === 'win32' && cmd.endsWith('.cmd');

  return new Promise((resolve) => {
    const child = spawn(cmd, [...base, ...args], {
      shell: useShell,
      env: process.env,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    child.on('error', (err) => {
      resolve({
        status: 500,
        ok: false,
        body: {
          error: {
            type: 'spawn_error',
            message: `无法启动 yzj-cli: ${err.message}`,
            hint: '确认容器/主机已安装 @yunzhijia/cli，或设置 YZJ_CLI_PATH',
          },
        },
      });
    });
    child.on('close', (code) => {
      const status = EXIT_TO_HTTP[code] ?? 500;
      if (code === 0) {
        let parsed = stdout;
        let isJson = false;
        try {
          parsed = JSON.parse(stdout);
          isJson = true;
        } catch (_) {
          /* 非 JSON（如 --jq 裸文本）原样返回 */
        }
        // 若是 CLI 信封 {success, identity, data}，只取业务 data；否则原样
        let data = parsed;
        if (
          isJson &&
          parsed &&
          typeof parsed === 'object' &&
          'data' in parsed &&
          ('success' in parsed || 'identity' in parsed)
        ) {
          data = parsed.data;
        }
        resolve({ status: 200, ok: true, body: { data } });
        return;
      }
      // 失败：stderr 单行错误 JSON
      let err = { type: 'cli_error', message: stderr.trim() || `exit ${code}` };
      try {
        const parsed = JSON.parse(stderr.trim().split('\n').pop());
        err = {
          type: parsed.type || parsed.error || 'cli_error',
          message: parsed.message || parsed.msg || err.message,
          hint: parsed.hint,
          code: parsed.errorCode ?? parsed.code,
          subtype: parsed.subtype,
        };
      } catch (_) {
        /* 保持原始 stderr */
      }
      err.exitCode = code;
      if (stderr && !err.stderr) err.stderr = stderr.trim();
      resolve({ status, ok: false, body: { error: err } });
    });
  });
}

module.exports = { execCli, EXIT_TO_HTTP, entry };
