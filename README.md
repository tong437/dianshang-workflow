# 带货工作台

第一阶段本地网页。商品任务关联候选商品、对标素材、内容简报和投流草案。

## 本地运行

需要 Node.js 22 或以上版本。百应自动选品使用本机 Microsoft Edge 和工作台连接扩展。

```sh
npm ci
npm run dev
```

打开 <http://127.0.0.1:4173/>。运行 `npm run check` 可检查 JavaScript 语法，运行 `npm test` 可运行数据接入测试。

## 板块

| 板块 | 第一阶段功能 |
| --- | --- |
| 选品池 | 手动录入、CSV 导入、搜索和筛选、维护选品理由与推广资格 |
| 商品任务 | 确认商品及所在平台后创建任务，查看当前进度 |
| 对标素材 | 搜索本地素材库，按任务保存来源、互动快照、人工拆解和采用状态 |
| 内容简报 | 按平台编辑短视频或图文草案，关联已采用的参考 |
| 投流测算 | 为抖音任务记录试投假设，计算结算佣金、净收益和保本获客成本 |
| 数据源 | 集中查看精选联盟、小红书选品中心、第三方内容搜索及千川的接入状态 |

示例商品和图片仅用于演示。业务记录保存在当前浏览器的 localStorage。CSV 模板位于 `dist/products-template.csv`。

`dist/app.js` 管理页面和交互，`dist/model.js` 管理数据读取、导入和计算。`server/` 负责平台查询和凭证，后续网页与移动端可共用同一套业务接口。

## 开发协作

日常从最新的 `main` 创建短生命周期分支，提交 PR，检查通过后使用 Squash 合并。命名、提交示例和本地检查见[协作规范](CONTRIBUTING.md)。

## 百应自动选品

首次使用时，在 Edge 地址栏打开 `edge://extensions`，开启开发人员模式，点击「加载解压缩的扩展」，选择本项目的 `browser-extension` 文件夹。然后在同一个 Edge 中打开已登录的百应选品广场和本机工作台（默认端口 4173）。刷新工作台，进入「百应自动选品」并启动任务。运行期间保持两个标签页打开即可。

工作台在已有的百应标签页提交搜索，从网页商品卡读取到手价、月销、佣金、店铺分和主图，再应用基础筛选及附加排序。工作台保留搜索词、来源、读取时间和推荐理由，推荐前三名自动进入本地选品池。

每轮最多搜索 4 个关键词，每个词读取当前页面已经加载的商品卡，最多 48 张。已有商品优先按商品 ID 更新，商品卡未公开 ID 时使用商品标题和店铺匹配。选品结果存于本机配置目录。

### 商品发现和来源刷新

- 「百应发现入口」可以按选品广场类目查商品，也可按联盟榜单的榜种、类目、时间和带货体裁查候选。热点趋势保存话题和关联商品，同行跟选依赖账号已有的关注数据。
- 「爆款跟进」和「类目挖掘」可直接运行。也可改来源和策略条件后为策略命名保存。「仅刷新商品库」只更新该来源的快照。
- 「商品库」按来源展示最近一次成功采集及其覆盖范围，点击商品可追溯历次观察。过期来源在运行策略时刷新，刷新失败时保留上次结果。榜单和热点按 1 小时判断时效，选品广场和同行按 6 小时判断。
- 商品库、保存的策略及候选任务保存在本机 SQLite 中。同一来源只把当次可确认的结果标为已采集，页面会提示部分覆盖。推广前需以百应当前显示的佣金和权限为准。

### 抖音与视频号的入池规则

两端共用基础筛选、制作可行性和综合评分。视频号可从关键词或微信小店类目读取最多 48 件，按商品 ID 入库。默认价格 5–100 元，月销至少 100，佣金率至少 5%，店铺分为抖音 85/100、视频号 4.25/5。视频号明确不可加橱窗的商品不自动推荐。投流比例与预计佣金金额分别展示。

- 选品结果默认优先按制作可行性分档，档内按综合分排序。每轮只自动选前三名，已在池内或手动移出的名次不递补，其他通过筛选的商品可勾选。仅刷新商品库不会新增入池。
- 商品库跨页按综合分降序，旧记录按默认权重补分，月销或佣金缺失时不评分。两端均可从商品库手动入池。手动加入不检查自动筛选门槛，推广资格仍需核验。
- 搁置保留在选品池，移出后仍可在商品库重新入池，已有任务和备注保留。视频号最近 100 条任务日志保存在当前浏览器，最近的推荐列表保存在当前标签页会话。

### 选品阶段计划与验收

| 阶段 | 已实现与验收方式 |
| --- | --- |
| 数据接入 | 百应网页商品卡自动入库。同页也可选择已取得的百应商品响应 JSON，点击「导入并筛选」。 |
| 基础筛选与附加排序 | 按到手价、月销、佣金和店铺分筛选，再按可配置的演示性、复购潜力和受众匹配权重排序。导入响应的推广资格显示待核验。 |
| 更新入库 | 每轮推荐前三名自动进入选品池。以后观察到同一商品时更新已知字段，未返回的商品继续保留。主图按这次提供的地址展示，售价变化时可以继续复用已有主图。 |
| 实时来源验收 | 用真实百应搜索批次核对价格、月销、佣金和主图。抖音后台搜索曾返回 `11001`，小红书官方买手选品数据仍待接入。 |

[百应采集流程参考](https://github.com/jyjyjason-art/buyin-map-blast-collector) · [商品字段参考](https://github.com/zen-studio-labs/douyin-mcp/blob/main/README.zh-CN.md)

## 对标素材来源

搜索覆盖工作台里所有已保存的作品。可将抖音或小红书分享链接添加到商品任务，再保存拆解和采用状态。在线对标搜索在验证替代数据源后接入。

## 后续实施与验收

| 顺序 | 实施内容 | 验收条件 |
| --- | --- | --- |
| 1 | 对标搜索与素材入库 | 本地素材可跨任务复用。配置凭证后，用真样本测关键词命中率、作品链接可打开率和每批费用。以《打短视频0-1思路！》作为抖音回归样本之一。 |
| 2 | 选品数据 | 验证精选联盟实际达人权限和部署条件。搜索、商品详情、佣金与账号推广资格能对应官方结果。小红书继续支持官方端核验和导入，第三方数据用于找候选。 |
| 3 | 简报与生成 | 基于已采用对标和已核对商品资料生成可编辑简报，保留版本和证据。抖音验证分镜到预览，小红书验证封面与逐页输出，记录生成费用。 |
| 4 | 发布与复盘 | 审核后到官方端挂品发布，回填作品链接和状态。导入自然表现、归因成交、退款和结算数据，支持按商品和素材复盘。 |
| 5 | 千川投流 | 验证授权账号的只读报表，再联调预算预览和人工确认。以平台回执、实际消耗和结算数据验收。 |

## 演示商品图

`dist/assets/demo-products.jpg` 由内置 ImageGen 生成。使用 CSS 从同一张图组选取六个商品缩略图。

<details>
<summary>生成提示词</summary>

> Create one square contact sheet for ecommerce product thumbnails, exactly nine independent equal-size square tiles in a mathematically aligned 3-column by 3-row grid with zero gaps, zero padding and no drawn dividers, no text, no logos, no labels. Every tile has one distinct product centered with breathing room, and an editorial realistic studio product photograph, soft daylight and subtle cast shadows. Row 1 left to right: cool gray set of two stacked translucent rectangular home storage boxes with rounded white lids on pale blue-gray background; moss green rectangular reusable vacuum compression packing bag with a few folded clothes on pale mint backdrop; warm orange and aluminum foldable camping lantern on warm tan backdrop. Row 2 left to right: brushed stainless steel ivory slim vacuum travel bottle with rounded lid on desaturated lavender; muted blue compact palm-size handheld fabric lint shaver on icy pale blue; blond wood square single-level compact desktop organizer with compartments on soft cream. Row 3 left to right: white and pale yellow pet lint roller on pale peach; blue gray cleaning brush on soft teal; a white compact drawer divider on pale cool gray. Catalog product photography, standalone products, no hands, no people, no lettering, no watermarks. Each item stays fully inside its own tile.

</details>
