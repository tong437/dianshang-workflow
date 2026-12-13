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
| 投流测算 | 跨抖音商品筛选视频，按当天剩余广告费和可承受亏损安排试投，回填实绩并复盘 |
| 数据源 | 集中查看精选联盟、小红书选品中心、第三方内容搜索及千川的接入状态 |

示例商品和图片仅用于演示。业务记录保存在当前浏览器的 localStorage。CSV 模板位于 `dist/products-template.csv`。

`dist/app.js` 管理页面和交互，`dist/model.js` 管理数据读取、导入和计算。`server/` 负责平台查询和凭证，后续网页与移动端可共用同一套业务接口。

## 开发协作

日常从最新的 `main` 创建短生命周期分支，提交 PR，检查通过后使用 Squash 合并。命名、提交示例和本地检查见[协作规范](CONTRIBUTING.md)。

## 百应自动选品

首次使用时，在 Edge 地址栏打开 `edge://extensions`，开启开发人员模式，点击「加载解压缩的扩展」，选择本项目的 `browser-extension` 文件夹。然后在同一个 Edge 中打开已登录的百应选品广场和本机工作台（默认端口 4173）。刷新工作台，进入「百应自动选品」并启动任务。运行期间保持两个标签页打开即可。

工作台在已有的百应标签页提交搜索，从网页商品卡读取到手价、月销、佣金、店铺分和主图，再应用基础筛选及附加排序。工作台保留搜索词、来源、读取时间和推荐理由，推荐自动进入本地选品池。

每轮最多搜索 4 个关键词，每个词读取当前页面已经加载的商品卡，最多 48 张。已有商品优先按商品 ID 更新，商品卡未公开 ID 时使用商品标题和店铺匹配。选品结果存于本机配置目录。

### 商品发现和来源刷新

- 「百应发现入口」可以按选品广场类目查商品，也可按联盟榜单的榜种、类目、时间和带货体裁查候选。热点趋势保存话题和关联商品，同行跟选依赖账号已有的关注数据。
- 「爆款跟进」和「类目挖掘」可直接运行。也可改来源和策略条件后为策略命名保存。「仅刷新商品库」只更新该来源的快照。
- 「商品库」按来源展示最近一次成功采集及其覆盖范围，点击商品可追溯历次观察。过期来源在运行策略时刷新，刷新失败时保留上次结果。榜单和热点按 1 小时判断时效，选品广场和同行按 6 小时判断。
- 商品库、保存的策略及候选任务保存在本机 SQLite 中。同一来源只把当次可确认的结果标为已采集，页面会提示部分覆盖。推广前需以百应当前显示的佣金和权限为准。

### 选品阶段计划与验收

| 阶段 | 已实现与验收方式 |
| --- | --- |
| 数据接入 | 百应网页商品卡自动入池。同页也可选择已取得的百应商品响应 JSON，点击「导入并筛选」。 |
| 基础筛选与附加排序 | 按到手价、月销、佣金和店铺分筛选，再按可配置的演示性、复购潜力和受众匹配权重排序。导入响应的推广资格显示待核验。 |
| 更新入库 | 首轮推荐进入选品池。以后观察到同一商品时更新已知字段，未返回的商品继续保留。主图按这次提供的地址展示，售价变化时可以继续复用已有主图。 |
| 实时来源验收 | 用真实百应搜索批次核对价格、月销、佣金和主图。抖音后台搜索曾返回 `11001`，小红书官方买手选品数据仍待接入。 |

[百应采集流程参考](https://github.com/jyjyjason-art/buyin-map-blast-collector) · [商品字段参考](https://github.com/zen-studio-labs/douyin-mcp/blob/main/README.zh-CN.md)

## 对标素材来源

搜索覆盖工作台里所有已保存的作品。可将抖音或小红书分享链接添加到商品任务，再保存拆解和采用状态。在线对标搜索在验证替代数据源后接入。

## 抖音投流测算

首页先填写今天剩余的广告费和能承受的亏损，需自行扣除已花及已安排的部分。选择「添加视频」加入候选，或点「用模拟数据试一遍」体验五条视频的分配。额度按北京时间当天有效，回填真实数据后须重新确认。重新分配会替换建议，系统不会执行投放或自动扣账。

「自然表现」记录同一成片累计的纯自然数据。满 1000 播放且回传完整后，用点击、支付、退款和千次播放结算佣金辅助首试排序。门槛为待验证的经验规则。自然数据不能证明付费增量，切换成片版本需重填。

1. 展开「高级设置」可按素材版本新建试投卡。生成和素材库未接入时，可用占位名称或手填链接。脚本预检只记录可核对的项，成片后才能记录真人感；四项人工评分用于改片，不预测转化。
2. 投前把本轮新增固定成本与每笔支付订单的变动成本分开填。单笔净贡献为扣预期退款后的单笔佣金减去变动成本。三档净收益分别扣除广告费、固定成本和当档订单的变动成本。未知值不按 0 处理。可额外记下预算能控制到的层级、最小可执行花费和可承受亏损，用于检查零成交时的广告费上限。
3. 在同一张卡手工回填消耗、归因成交、退款和结算。演示数据单独标注。锁定本轮投前假设，回填本身可更新。新口径只有在实绩回传成熟且归因口径、订单范围均匹配时才比较预测偏差。实际其他成本填实际总额，不再扣一次预测成本。增量估计必须单独记录对照方式和依据，不能用归因订单替代。

旧卡保持原计算口径，不用于策略建议。未回填的旧卡可以复核固定成本、补录变动成本后按新口径保存。已回填的旧卡仍保留原测算。

没有实投记录时可在「投流测算 → 用模拟数据试一遍 → 查看七种模拟投放结果」打开独立样例。模拟审片使用时间点和一个优先修改项；模拟报表沿用正式报表的字段校验，但始终带演示标记，不写入工作区。七种情景覆盖冷启动、无消耗、回传未完成、成熟零单、混合归因、小步复测和带对照的加一档。这里没有调用 Short Video Ads Master 或 Ocean Watch，也没有使用千川真实账户。后续分别接入真实成片诊断和脱敏报表，真实千川只读接入单独验证。

通用规则引擎（`fixed-checkpoint-v2`）随试投卡显示建议动作、新增广告费、依据和下一次判断条件。结算后亏损或持平、退款达到一半、对照增量非正均不追加。首页按加投、复测、首试排序，整档检查广告费和含新增固定成本的风险额度，同一素材或商品级预算避免重复分配。没有分发、回传未完、口径不符和成熟零单会分别处理。加投必须有与下一档金额对应的随机对照保守下限和可承受风险，不能拿归因订单、累计 ROI 或当前一档线性外推。页面的合成演示不写入工作区。

滑块或数值框调整时实时预览复测、首试、加投与保留金额，点击「确认今日额度」才保存。每条已回填的卡可点「查看复盘」。收益瀑布图从结算佣金扣除广告费和实际其他成本，未结算或成本缺失时不绘制净收益。漏斗逐环节比较同商品、同订单范围、同来源及同归因口径的较早成熟卡，统计结束必须早于本轮开始，每个环节至少 3 张可比卡才显示中位数，供排查参考。模拟历史仅用于演练。

趋势图按需加载本地 ECharts，切换累计消耗、确认支付和结算净收益。仅消耗图展示试投检查点和零成交广告费上限。时间轴使用记录时刻，旧快照没有保存的结算数据会留空。正式卡先指定唯一成片，回填时确认数据只覆盖这条视频，才能累积快照。时间线只展示同起点、同平台计划 ID、同订单范围、同来源及同归因口径的最近 12 个快照，回传未完的支付数据留空。漏斗可分别回填曝光、有效停留、商品点击、支付和结算订单数，只有确认逐级包含、前后都有有效计数且数据状态允许时才计算相邻转化率。演练图表使用同一条虚构成片的连续快照，不把七种独立策略情景串成时间序列。

接真实报表时，将同一统计窗口的报表字段映射成与 `buildTrafficActual` 一致的输入，另加 `source: 'report'`、`reportId`（稳定来源记录 ID）和 `planKey: plan.id`，再调用 `normalizeTrafficReport(input, plan)`，将返回值传给 `evaluateTrafficStrategy(plan, { report })`。未能确认订单范围或回传状态时保留未知，不猜测。当前提供数据校验与映射入口，不连接广告账户、不导入平台报表、不执行建议。

旧投流草案会保留为一张试投卡，原订单数放在基准情景，佣金标为待核验。试投卡保存在 `tasks[].trafficPlans[]`。接入素材库或生成结果时，可用 `dist/traffic.js` 的 `linkTrafficAsset(plan, { assetId, versionId, stage, label, url })` 返回更新后的试投卡，再写回工作区。关联新版本会清空旧诊断，已回填的卡不允许更换素材。当前不会生成视频、自动审片、读取千川报表或写入投放账户。后续优先补真实报表样例与导入，再验证授权账户的只读接入。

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
