'use strict';

/**
 * 类型化 HTTP 端点。每个端点映射到一条已验证的 yzj-cli 命令，
 * 参数映射与 n8n 节点 commandBuilder.ts 保持一致。
 * 成功返回 { data }；失败返回 { error } 并带对应 HTTP 状态码。
 * 读端点可选 ?jq=<expr> 追加 --jq 过滤。
 */

const express = require('express');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execCli } = require('./cli');

function buildRouter() {
  const router = express.Router();

  // ---- helpers ----
  const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);
  const run = async (res, args) => {
    const r = await execCli(args);
    res.status(r.status).json(r.body);
  };
  const flag = (arr, name, value) => {
    if (value !== undefined && value !== null && String(value) !== '') arr.push(name, String(value));
  };
  const multi = (arr, name, value) => {
    if (value === undefined || value === null || value === '') return;
    const parts = Array.isArray(value) ? value : String(value).split(',');
    for (const raw of parts) {
      const v = String(raw).trim();
      if (v) arr.push(name, v);
    }
  };
  const boolFlag = (arr, name, value) => {
    if (value === true || value === 'true' || value === 1 || value === '1') arr.push(name);
  };
  const jsonStr = (v) => {
    if (v === undefined || v === null || v === '') return '';
    return typeof v === 'string' ? v : JSON.stringify(v);
  };
  const maybeJq = (req, arr) => flag(arr, '--jq', req.query.jq);

  // ================= health / me =================
  router.get('/whoami', h((_req, res) => run(res, ['whoami'])));

  // ================= contact =================
  router.get('/contact/me', h((_req, res) => run(res, ['whoami'])));
  router.get('/contact/users/search', h((req, res) => {
    const a = ['contact', 'user', 'search'];
    flag(a, '--keyword', req.query.keyword);
    maybeJq(req, a);
    return run(res, a);
  }));
  router.get('/contact/users', h((req, res) => {
    const a = ['contact', 'user', 'get'];
    multi(a, '--open-id', req.query.openIds);
    maybeJq(req, a);
    return run(res, a);
  }));
  router.get('/contact/departments/:orgId', h((req, res) => {
    const a = ['contact', 'dept', 'get', '--org-id', req.params.orgId];
    maybeJq(req, a);
    return run(res, a);
  }));

  // ================= im =================
  router.post('/im/messages', h((req, res) => {
    const b = req.body || {};
    const msgType = b.msgType || 'text';
    const a = ['im', 'message', 'send', '--msg-type', msgType];
    flag(a, '--group-id', b.groupId);
    flag(a, '--to-open-id', b.toOpenId);
    if (msgType !== 'file') flag(a, '--content', b.content);
    if (msgType === 'file') flag(a, '--file-id', b.fileId);
    if (msgType === 'richText') multi(a, '--image', b.imageIds);
    if (msgType !== 'file') {
      multi(a, '--at-open-id', b.atOpenIds);
      boolFlag(a, '--at-all', b.atAll);
      flag(a, '--reply-msg-id', b.replyMsgId);
    }
    return run(res, a);
  }));
  router.post('/im/messages/:msgId/recall', h((req, res) => {
    const b = req.body || {};
    const a = ['im', 'message', 'recall', '--msg-id', req.params.msgId];
    flag(a, '--group-id', b.groupId);
    flag(a, '--to-open-id', b.toOpenId);
    return run(res, a);
  }));
  router.get('/im/messages', h((req, res) => {
    const a = ['im', 'message', 'list'];
    flag(a, '--group-id', req.query.groupId);
    flag(a, '--type', req.query.type || 'newest');
    flag(a, '--limit', req.query.limit);
    flag(a, '--msg-id', req.query.msgId);
    maybeJq(req, a);
    return run(res, a);
  }));
  router.get('/im/messages/search', h((req, res) => {
    const a = ['im', 'message', 'search'];
    flag(a, '--keyword', req.query.keyword);
    flag(a, '--group-id', req.query.groupId);
    flag(a, '--sender-open-id', req.query.senderOpenId);
    flag(a, '--start', req.query.start);
    flag(a, '--end', req.query.end);
    maybeJq(req, a);
    return run(res, a);
  }));
  router.get('/im/groups/recent', h((req, res) => {
    const a = ['im', 'group', 'recent'];
    flag(a, '--limit', req.query.limit);
    flag(a, '--page', req.query.page);
    maybeJq(req, a);
    return run(res, a);
  }));
  router.get('/im/groups/search', h((req, res) => {
    const a = ['im', 'group', 'search'];
    flag(a, '--keyword', req.query.keyword);
    maybeJq(req, a);
    return run(res, a);
  }));
  router.get('/im/groups/:groupId/members', h((req, res) => {
    const a = ['im', 'group', 'members', 'list', '--group-id', req.params.groupId];
    maybeJq(req, a);
    return run(res, a);
  }));

  // ================= doc =================
  router.get('/doc/workspaces', h((req, res) => {
    const a = ['doc', 'workspace', 'list'];
    flag(a, '--type', req.query.type);
    maybeJq(req, a);
    return run(res, a);
  }));
  router.get('/doc/workspaces/:id', h((req, res) => run(res, ['doc', 'workspace', 'get', '--id', req.params.id])));
  router.get('/doc/nodes', h((req, res) => {
    const a = ['doc', 'list'];
    flag(a, '--workspace', req.query.workspace);
    flag(a, '--parent-id', req.query.parentId);
    maybeJq(req, a);
    return run(res, a);
  }));
  router.get('/doc/documents/search', h((req, res) => {
    const a = ['doc', 'search'];
    flag(a, '--keyword', req.query.keyword);
    flag(a, '--workspace', req.query.workspace);
    maybeJq(req, a);
    return run(res, a);
  }));
  router.get('/doc/documents/:id', h((req, res) => run(res, ['doc', 'get', '--id', req.params.id])));
  router.get('/doc/documents/:id/blocks', h((req, res) => run(res, ['doc', 'block', 'list', '--id', req.params.id])));
  router.get('/doc/documents/:id/download', h((req, res) => run(res, ['doc', 'download', '--id', req.params.id])));
  router.post('/doc/documents', h((req, res) => {
    const b = req.body || {};
    const a = ['doc', 'create'];
    flag(a, '--workspace', b.workspace);
    flag(a, '--title', b.title);
    return run(res, a);
  }));
  router.post('/doc/folders', h((req, res) => {
    const b = req.body || {};
    const a = ['doc', 'folder', 'create'];
    flag(a, '--workspace', b.workspace);
    flag(a, '--title', b.title);
    return run(res, a);
  }));
  router.put('/doc/documents/:id/content', h((req, res) => {
    const b = req.body || {};
    const a = ['doc', 'write', '--id', req.params.id];
    flag(a, '--content', b.content);
    flag(a, '--mode', b.mode || 'overwrite');
    return run(res, a);
  }));
  router.delete('/doc/documents/:id', h((req, res) => {
    const a = ['doc', 'delete', '--id', req.params.id];
    boolFlag(a, '--yes', req.query.confirm);
    return run(res, a);
  }));

  // ================= sheet =================
  router.post('/sheet/tables', h((req, res) => {
    const b = req.body || {};
    const a = ['sheet', 'create'];
    flag(a, '--workspace', b.workspace);
    flag(a, '--title', b.title);
    return run(res, a);
  }));
  router.get('/sheet/tables/:docId', h((req, res) => {
    const a = ['sheet', 'get', '--id', req.params.docId];
    boolFlag(a, '--lite', req.query.lite);
    maybeJq(req, a);
    return run(res, a);
  }));
  router.get('/sheet/tables/:docId/tables/:tableId', h((req, res) =>
    run(res, ['sheet', 'table', 'get', '--id', req.params.docId, '--table-id', req.params.tableId])));
  router.get('/sheet/tables/:docId/tables/:tableId/records', h((req, res) => {
    const a = ['sheet', 'record', 'list', '--id', req.params.docId, '--table-id', req.params.tableId];
    flag(a, '--filter', jsonStr(req.query.filter));
    flag(a, '--text-value', req.query.textValue);
    maybeJq(req, a);
    return run(res, a);
  }));
  router.post('/sheet/tables/:docId/tables/:tableId/records', h((req, res) => {
    const a = ['sheet', 'record', 'create', '--id', req.params.docId, '--table-id', req.params.tableId];
    flag(a, '--records', jsonStr((req.body || {}).records));
    return run(res, a);
  }));
  router.patch('/sheet/tables/:docId/tables/:tableId/records', h((req, res) => {
    const a = ['sheet', 'record', 'update', '--id', req.params.docId, '--table-id', req.params.tableId];
    flag(a, '--records', jsonStr((req.body || {}).records));
    return run(res, a);
  }));
  router.delete('/sheet/tables/:docId/tables/:tableId/records', h((req, res) => {
    const a = ['sheet', 'record', 'delete', '--id', req.params.docId, '--table-id', req.params.tableId];
    multi(a, '--record-ids', req.query.recordIds);
    boolFlag(a, '--yes', req.query.confirm);
    return run(res, a);
  }));

  // ================= calendar =================
  router.get('/calendar/events', h((req, res) => {
    const a = ['calendar', 'event', 'list'];
    flag(a, '--start', req.query.start);
    flag(a, '--end', req.query.end);
    maybeJq(req, a);
    return run(res, a);
  }));
  router.get('/calendar/rooms', h((req, res) => {
    const a = ['calendar', 'room', 'find'];
    flag(a, '--start', req.query.start);
    flag(a, '--end', req.query.end);
    flag(a, '--open-id', req.query.openId);
    maybeJq(req, a);
    return run(res, a);
  }));
  router.get('/calendar/events/:id', h((req, res) => run(res, ['calendar', 'event', 'get', '--id', req.params.id])));
  router.get('/calendar/events/:id/participants', h((req, res) =>
    run(res, ['calendar', 'event', 'participants', '--id', req.params.id])));
  router.post('/calendar/events', h((req, res) => {
    const b = req.body || {};
    const a = ['calendar', 'event', 'create'];
    flag(a, '--title', b.title);
    flag(a, '--start', b.start);
    flag(a, '--end', b.end);
    multi(a, '--open-id', b.openIds);
    multi(a, '--meet-organizer-open-ids', b.organizerOpenIds);
    return run(res, a);
  }));
  router.patch('/calendar/events/:id', h((req, res) => {
    const b = req.body || {};
    const a = ['calendar', 'event', 'update', '--id', req.params.id];
    flag(a, '--title', b.title);
    flag(a, '--start', b.start);
    flag(a, '--end', b.end);
    return run(res, a);
  }));
  router.delete('/calendar/events/:id', h((req, res) => {
    const a = ['calendar', 'event', 'delete', '--id', req.params.id];
    boolFlag(a, '--yes', req.query.confirm);
    return run(res, a);
  }));

  // ================= approval =================
  router.get('/approval/flows', h((req, res) => {
    const a = ['approval', 'flow', 'list'];
    flag(a, '--type', req.query.type || 'todo');
    flag(a, '--keyword', req.query.keyword);
    flag(a, '--serial-no', req.query.serialNo);
    maybeJq(req, a);
    return run(res, a);
  }));
  router.get('/approval/flows/detail', h((req, res) => {
    const a = ['approval', 'flow', 'get'];
    flag(a, '--form-def-id', req.query.formDefId);
    flag(a, '--form-inst-id', req.query.formInstId);
    return run(res, a);
  }));

  // ================= attendance =================
  router.get('/attendance/records', h((req, res) => {
    const a = ['attendance', 'record', 'list'];
    flag(a, '--start', req.query.start);
    flag(a, '--end', req.query.end);
    multi(a, '--open-id', req.query.openIds);
    maybeJq(req, a);
    return run(res, a);
  }));

  // ================= workreport =================
  router.get('/workreport/reports', h((req, res) => {
    const a = ['workreport', 'report', 'list'];
    flag(a, '--type', req.query.type);
    flag(a, '--open-id', req.query.openId);
    maybeJq(req, a);
    return run(res, a);
  }));
  router.get('/workreport/reports/detail', h((req, res) => {
    const a = ['workreport', 'report', 'get'];
    multi(a, '--id', req.query.ids);
    return run(res, a);
  }));
  router.get('/workreport/templates', h((_req, res) => run(res, ['workreport', 'template', 'list'])));
  router.get('/workreport/templates/:formCodeId', h((req, res) =>
    run(res, ['workreport', 'template', 'get', '--form-code-id', req.params.formCodeId])));
  router.post('/workreport/reports', h((req, res) => {
    const b = req.body || {};
    const a = ['workreport', 'report', 'submit'];
    flag(a, '--form-def-id', b.formDefId);
    flag(a, '--widget-value', jsonStr(b.widgetValue));
    return run(res, a);
  }));

  // ================= lightcloud =================
  router.get('/lightcloud/apps', h((req, res) => {
    const a = ['lightcloud', 'app', 'list'];
    flag(a, '--keyword', req.query.keyword);
    maybeJq(req, a);
    return run(res, a);
  }));
  router.get('/lightcloud/apps/:appId/forms', h((req, res) => {
    const a = ['lightcloud', 'form', 'list', '--lightcloud-app-id', req.params.appId];
    flag(a, '--keyword', req.query.keyword);
    maybeJq(req, a);
    return run(res, a);
  }));
  router.get('/lightcloud/forms/:formCodeId/schema', h((req, res) =>
    run(res, ['lightcloud', 'form', 'schema', '--form-code-id', req.params.formCodeId])));
  router.get('/lightcloud/apps/:appId/forms/:formCodeId/records', h((req, res) => {
    const a = ['lightcloud', 'record', 'list', '--lightcloud-app-id', req.params.appId, '--form-code-id', req.params.formCodeId];
    flag(a, '--keyword', req.query.keyword);
    flag(a, '--start', req.query.start);
    flag(a, '--end', req.query.end);
    maybeJq(req, a);
    return run(res, a);
  }));

  // ================= files =================
  // 上传：body { path } 用服务端本地路径；或 { filename, base64 } 写临时文件后上传
  router.post('/files/upload', h(async (req, res) => {
    const b = req.body || {};
    let filePath = b.path;
    let tmp = null;
    if (!filePath && b.base64) {
      tmp = path.join(os.tmpdir(), `yzj-upload-${Date.now()}-${(b.filename || 'file').replace(/[^\w.\-]/g, '_')}`);
      fs.writeFileSync(tmp, Buffer.from(b.base64, 'base64'));
      filePath = tmp;
    }
    if (!filePath) {
      return res.status(400).json({ error: { type: 'bad_request', message: '需提供 path 或 { filename, base64 }' } });
    }
    try {
      return await run(res, ['file', 'upload', '--file', filePath]);
    } finally {
      if (tmp) fs.promises.unlink(tmp).catch(() => {});
    }
  }));
  // 下载：CLI 落到临时文件后以二进制流返回
  router.get('/files/:fileId', h(async (req, res) => {
    const tmp = path.join(os.tmpdir(), `yzj-dl-${Date.now()}-${req.params.fileId}`);
    const r = await execCli(['file', 'download', '--id', req.params.fileId, '--output', tmp, '--overwrite']);
    if (!r.ok) {
      fs.promises.unlink(tmp).catch(() => {});
      return res.status(r.status).json(r.body);
    }
    res.download(tmp, (err) => {
      fs.promises.unlink(tmp).catch(() => {});
      if (err && !res.headersSent) res.status(500).json({ error: { type: 'server_error', message: err.message } });
    });
  }));

  return router;
}

module.exports = { buildRouter };
