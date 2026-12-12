# 开元族谱 · OpenZupu

开元族谱是一个可自行部署的家谱管理系统。可以按房支整理人物、记录世系和文献依据，也可以把同一部谱书交给多位编修者协作。

[中文使用指南](docs/USER_GUIDE.md) · [English](README_EN.md) · [在线演示](https://openzupu-demo-web.vercel.app/login)

## 先看一部谱书

在演示登录页选择 **以访客身份浏览示例**。访客只读，公开演示关闭注册。首次连接可能需要等待服务启动。打开张氏谱书，在名册里按世代筛选，再点击人物行的 **世系** 查看这支家族。演示内容为示例资料，请勿在公开实例提交真实档案。

| 场景 | 可用功能 |
| --- | --- |
| 查找人物 | 谱书馆网格和列表、谱名与简介搜索、按姓名别名和字辈检索、世代与在世状态筛选 |
| 编修档案 | 头像、谱名与字号、生卒原文、地点、亲属、履历、自定义字段和逐项引文 |
| 核对世系 | 祖先与后代视图、扇形图、中式竖排打印、字辈诗和亲属世次核对 |
| 分析和交换 | 统计明细、年表、迁徙地图、GEDCOM 与 JSON 导入、CSV 和 GraphML 导出 |

前端位于 [apps/web](apps/web)，使用 Next.js、React 和 Tailwind CSS。后端位于 [apps/api](apps/api)，使用 NestJS。开发和生产均使用 PostgreSQL，Prisma 模型见 [packages/database](packages/database/prisma/schema.prisma)。

## 在本机运行

### Docker Compose

需要 Docker 和 Compose v2。首次安装时执行以下命令。已有配置请保留原文件。

```sh
git clone https://github.com/yuancafe/openZupu.git
cd openZupu
cp -n .env.example .env
```

在本机 `.env` 中分别填写 `POSTGRES_PASSWORD` 和 `JWT_SECRET`。使用两个独立的高强度随机值，数据库密码用十六进制等 URL 安全字符。不要提交此文件。Compose 会自行拼接数据库连接地址。

```sh
docker compose up --build -d
docker compose ps
```

访问 [本机登录页](http://localhost:3000/login)，选择 **创建新账号**。默认 `DEMO_MODE=false`，新实例没有预置账户。服务只绑定本机的 3000 和 3001 端口。PostgreSQL 数据保存在 `pgdata` 卷中。日常停用可执行 `docker compose down`，删除卷会丢失数据。API 容器启动时执行 `prisma db push`，升级已有实例前请先备份数据库并核对模型变动。

### 使用 Node.js 开发

推荐 Node.js 22、pnpm 9 和一个独立的 PostgreSQL 16 开发库。复制上面的配置模板，填写 `DATABASE_URL` 和 `JWT_SECRET`。仅加载自己核对过的本地配置，确保变量可导出给子进程。默认数据库地址仅由 Compose 容器内部构建，本机 Node 进程需要独立可达的数据库。

```sh
set -a
. ./.env
set +a
pnpm install --frozen-lockfile
pnpm --filter @openzupu/database build
pnpm --filter @openzupu/database db:push
pnpm dev
```

`db:push` 会修改目标数据库结构，首次开发请使用空库。访问 [前端](http://localhost:3000/login)、[API 健康检查](http://localhost:3001/api) 和 [接口文档](http://localhost:3001/api/docs)。不要给前后端进程同时设置相同的 `PORT`。

```sh
pnpm --filter api exec jest --runInBand
pnpm build
```

## 部署和更新

- 源码仓库使用 [master](https://github.com/yuancafe/openZupu/tree/master)。演示环境连接[独立仓库的 main 分支](https://github.com/yuancafe/openzupu-demo/tree/main)。两边独立更新。GitHub Actions 负责持续集成，演示发布由 Vercel 和 Render 的 Git 集成触发。
- [Render Blueprint](render.yaml) **专用于演示**，显式启用 `DEMO_MODE=true` 并绑定独立的 `DEMO_DATABASE_URL`。启动脚本只在用户、项目和地名表均为空时播种。不要将演示环境指向真实家谱库。自建实例使用 `DATABASE_URL`、独立 `JWT_SECRET`、`DEMO_MODE=false`，在生产环境设置 `NODE_ENV=production` 和允许的前端来源 `CORS_ORIGINS`。多个来源用逗号分隔，生产站点使用 HTTPS。
- Vercel 的项目根目录设为 `apps/web`，允许构建读取工作区依赖。构建前设置 `API_URL`，也可使用兼容变量 `NEXT_PUBLIC_API_URL`。地址必须以 `/api` 结尾且不含凭据。前者优先，未设置时指向 `http://localhost:3001/api`。Docker 内使用 `http://api:3001/api`。浏览器请求同源的 `/backend/*`，Next.js 转发至后端，浏览器会话使用 HttpOnly Cookie。修改上游地址后重建前端。
- 发布后分别检查 API 的 `/api`、前端 `/backend/auth/mode` 与 `/login`。确认登录后能打开谱书与人物页，并核对访客只读状态。自动构建完成后仍需验证实际页面。

## 资料边界

单谱导出省略跨谱关系，JSON 可用于同谱合并，完整迁移还需数据库备份。公开联邦检索只匹配明确标为 `Public` 的已故人物。未设置节点密钥时，符合条件的联邦接口允许匿名查询。OCR、联邦与 MCP 接口详见运行实例的 `/api/docs`。资料处理和权限说明见[使用指南](docs/USER_GUIDE.md)。

[MIT 许可证](LICENSE)
