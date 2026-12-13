# yunzhijia-api

把官方 CLI [`@yunzhijia/cli`](https://www.npmjs.com/package/@yunzhijia/cli)（`yzj-cli`）封装成**类型化 HTTP API** 的 sidecar 容器。n8n 或其它服务无需安装 CLI，只需发 HTTP 请求即可调用云之家的通讯录、IM、文档、多维表格、日历、审批、考勤、工作汇报、轻云等能力。

## 架构

```
┌─────────────┐  HTTP + Bearer  ┌───────────────────────┐
│ n8n / 其它   │ ─────────────▶ │ yunzhijia-api (本服务)  │
└─────────────┘                │  内装 @yunzhijia/cli     │
                               │  登录态: /home/node/.yzj-cli (卷) │
                               └──────────┬────────────┘
                                          │ spawn yzj-cli
                                          ▼
                                     云之家 OpenAPI
```

- **程序进镜像**：`@yunzhijia/cli` 与本服务在构建期安装。
- **登录态不进镜像**：容器启动后做一次设备码登录，`~/.yzj-cli` 挂卷持久化。

## 快速开始

```bash
# 方式一（推荐）：直接编辑 docker-compose.yml 中 environment 段（无需 .env 文件）
# 镜像已发布到阿里云：registry.cn-hangzhou.aliyuncs.com/qlhyuan/yunzhijia-api:latest
docker compose pull
docker compose up -d

# 首次登录（设备码，容器无浏览器）
docker compose exec yzj-api yzj-cli auth login --device
docker compose exec yzj-api yzj-cli whoami   # 验证
```

服务监听 `127.0.0.1:8787`（仅回环，不暴露公网）。

> 环境变量已内联到 `docker-compose.yml` 的 `environment:` 段，不再依赖外部 `.env`。无浏览器环境下推荐下面“登录网页”一次性完成登录 + 生成密钥。

## 登录网页（浏览器引导，替代 docker exec）

不想进容器敲命令时，直接用内置登录页：

1. 浏览器打开 `http://127.0.0.1:8787/`（容器映射端口后）
2. 点「开始登录并跳转认证页」→ 服务端发起 `yzj-cli auth login --device`，并**自动新标签打开云之家认证页**（URL 内已带授权码）
3. 在认证页完成授权后，本页轮询 `/login/status` 自动显示「登录成功」

对应接口（无需 Bearer，仅作引导）：`POST /login/start`、`GET /login/status`。

登录成功后，本页会展示**生成 API 访问密钥**的区域（见下）。

## 认证

所有 `/v1/*` 端点需请求头：

```
Authorization: Bearer <API 访问密钥>
```

密钥有三种来源（**优先级从高到低：密钥文件 > compose 内联 YZJ_API_KEY > shell 环境变量**）：

1. **网页生成（推荐）**：登录成功后在登录页点击「生成密钥」，服务端生成随机串写入持久卷 `~/.yzj-cli/api-key`（容器重启不丢），页面一次性明文展示，可复制。
2. **docker-compose 内联**：`docker-compose.yml` 的 `environment.YZJ_API_KEY` 直接填固定值（无密钥文件时生效）。
3. **shell 环境变量**：本地开发直接 `YZJ_API_KEY=xxx node src/index.js`。

生成/查询接口（无需 Bearer，仅回环可达）：`POST /config/api-key/generate`（生成并写文件，返回明文）、`GET /config/api-key`（返回是否已设置与掩码）。

> ⚠️ 安全：`/config/api-key/generate` 与登录接口本身无鉴权，依赖服务**仅绑定 `127.0.0.1`**、不暴露公网。切勿将端口开放到不可信网络。

`/health` 无需鉴权（供探活）。未配置任何密钥时服务对 `/v1` 直接返回 503（fail-closed）；仅本地调试可设 `YZJ_ALLOW_NO_AUTH=1`。

## 端点一览（类型化）

成功返回 `{ "data": ... }`；失败返回 `{ "error": { type, message, hint?, code?, exitCode } }`。
读端点可加 `?jq=<expr>` 追加 `--jq` 过滤（写端点不支持）。

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/health` | 探活（无鉴权） |
| GET | `/v1/whoami`、`/v1/contact/me` | 当前登录人 |
| GET | `/v1/contact/users/search?keyword=` | 搜同事 |
| GET | `/v1/contact/users?openIds=a,b` | 用户详情 |
| GET | `/v1/contact/departments/:orgId` | 部门下钻 |
| POST | `/v1/im/messages` | 发消息（body: groupId/toOpenId, msgType, content/fileId/imageIds, atOpenIds/atAll/replyMsgId） |
| POST | `/v1/im/messages/:msgId/recall` | 撤回 |
| GET | `/v1/im/messages?groupId=&type=&limit=&msgId=` | 历史消息 |
| GET | `/v1/im/messages/search?keyword=` | 搜消息 |
| GET | `/v1/im/groups/recent`、`/v1/im/groups/search?keyword=` | 会话/搜群 |
| GET | `/v1/im/groups/:groupId/members` | 群成员 |
| GET | `/v1/doc/workspaces[?type=]`、`/v1/doc/workspaces/:id` | 知识库列表/详情 |
| GET | `/v1/doc/nodes?workspace=&parentId=` | 浏览节点 |
| GET | `/v1/doc/documents/search?keyword=` | 搜文档 |
| GET | `/v1/doc/documents/:id`、`.../blocks`、`.../download` | 文档/块/下载(临时地址) |
| POST | `/v1/doc/documents`、`/v1/doc/folders` | 建文档/建目录 |
| PUT | `/v1/doc/documents/:id/content` | 写内容（body: content, mode） |
| DELETE | `/v1/doc/documents/:id?confirm=true` | 删文档（需 confirm） |
| POST | `/v1/sheet/tables` | 建多维表格 |
| GET | `/v1/sheet/tables/:docId[?lite=1]` | 表结构 |
| GET | `/v1/sheet/tables/:docId/tables/:tableId` | 数据表详情 |
| GET | `/v1/sheet/tables/:docId/tables/:tableId/records` | 查记录（filter/textValue） |
| POST / PATCH / DELETE | `.../records` | 增/改/删记录（DELETE 用 ?recordIds=&confirm=） |
| GET | `/v1/calendar/events?start=&end=` | 日程列表 |
| GET | `/v1/calendar/rooms?start=&end=` | 找会议室 |
| GET | `/v1/calendar/events/:id`、`.../participants` | 详情/参会人 |
| POST / PATCH / DELETE | `/v1/calendar/events[...]` | 建/改/删日程（DELETE 需 confirm） |
| GET | `/v1/approval/flows?type=&keyword=&serialNo=` | 审批列表 |
| GET | `/v1/approval/flows/detail?formDefId=&formInstId=` | 审批详情 |
| GET | `/v1/attendance/records?start=&end=&openIds=` | 打卡记录 |
| GET | `/v1/workreport/reports[?type=&openId=]` | 汇报列表 |
| GET | `/v1/workreport/reports/detail?ids=a,b` | 汇报正文 |
| GET | `/v1/workreport/templates[/:formCodeId]` | 模板列表/详情 |
| POST | `/v1/workreport/reports` | 提交汇报（body: formDefId, widgetValue） |
| GET | `/v1/lightcloud/apps[?keyword=]` | 轻云应用 |
| GET | `/v1/lightcloud/apps/:appId/forms` | 轻云表单 |
| GET | `/v1/lightcloud/forms/:formCodeId/schema` | 表单 schema |
| GET | `/v1/lightcloud/apps/:appId/forms/:formCodeId/records` | 轻云记录 |
| POST | `/v1/files/upload` | 上传（body: `{path}` 服务端路径 或 `{filename, base64}`） |
| GET | `/v1/files/:fileId` | 下载（返回二进制流） |

## 错误与 HTTP 状态映射

| CLI 退出码 | HTTP | 含义 |
|----|----|----|
| 0 | 200 | 成功 |
| 1 / 2 | 400 | 业务错误 / 参数或 jq 错误 |
| 3 | 401 | 认证/授权/配置错误（重新 `auth login`） |
| 4 | 502 | 网络错误 |
| 5 | 500 | CLI 内部错误 |
| 10 | 409 | 需确认（DELETE 类请加 `confirm=true`） |

## 在 n8n 中调用（无需自定义节点）

用内置 **HTTP Request** 节点：

- Method/URL：如 `GET http://host.docker.internal:8787/v1/contact/users/search?keyword=张三`
  （n8n 与 sidecar 同机 Docker 时用 `host.docker.internal`；同 compose 网络时用服务名）
- Headers：`Authorization: Bearer <API 访问密钥>`
- 响应即 `{ data }`，直接用表达式取 `data`。

## 本地开发（不用 Docker）

```bash
npm install
YZJ_API_KEY=dev YZJ_ALLOW_NO_AUTH=0 npm run dev
curl -H "Authorization: Bearer dev" http://127.0.0.1:8787/v1/whoami
```

需本机已 `npm i -g @yunzhijia/cli` 且完成 `yzj-cli auth login`。
