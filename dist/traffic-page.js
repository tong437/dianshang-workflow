import { trafficDimensions, trafficScenarios, assetStages, commissionSources, trafficDecisions, actualSources,
  suggestedTrafficCommission, forecastTraffic, reviewTraffic, trafficRisk, trafficUnits, trafficOrderBases,
  trafficMaturities, trafficLiftMethods, buildTrafficActual } from './traffic.js';
import { evaluateTrafficStrategy, trafficReadiness, trafficSimulation } from './traffic-strategy.js';
import { renderTrafficCharts, recordTrafficObservation, videoFunnelStages } from './traffic-charts.js';

export function renderTrafficSimulation({ html, money }) {
  const { plan, cases } = trafficSimulation();
  const displayMoney = value => value == null ? '—' : money(value);
  // These are consecutive synthetic snapshots, unlike the seven independent strategy scenarios.
  const frames = [
    ['2026-12-02', '2026-12-02T04:00:00Z', 0, 'mature', 0],
    ['2026-12-02', '2026-12-02T11:00:00Z', 12, 'pending', 500],
    ['2026-12-03', '2026-12-03T11:00:00Z', 24, 'pending', 1500],
    ['2026-12-03', '2026-12-05T11:00:00Z', 24, 'mature', 1500]
  ].map(([to, observedAt, spend, maturity, impressions]) => buildTrafficActual({
    source: 'demo', from: '2026-12-02', to, attribution: plan.attribution,
    orderBasis: 'paid', spend, orders: 0, maturity, videoScope: 'yes', videoNested: 'yes',
    'video-impressions': impressions, 'video-retained': Math.round(impressions * 0.28),
    'video-clicks': Math.round(impressions * 0.04), 'video-paid': 0
  }, plan, observedAt));
  const observations = frames.reduce((rows, actual) => recordTrafficObservation({ observations: rows }, actual), []);
  return `<section class="panel traffic-results traffic-after" data-traffic-simulation>
    <div class="panel-head"><div><h2>投流演练</h2><p>纯模拟，不登录千川、不写入工作区、不作为实投建议</p></div></div>
    <details class="traffic-details calculation-note"><summary>打开模拟数据与策略结果</summary>
      <p>同一虚构商品的独立情景，不是连续投放流水。审片时间点是示例，不来自真实成片。</p>
      <h3>投前审片示例</h3>
      <ul class="traffic-reference-list">${trafficDimensions.map(([key, title]) => {
        const evidence = plan.assessment.checks[key];
        return `<li>${html(title)} · ${evidence.score}/3 · ${html(evidence.evidence)}</li>`;
      }).join('')}</ul>
      <p>下一版只改一处 · ${html(plan.assessment.priority)}</p>
      <h3>报表回填与判断</h3>
      <div class="traffic-table-wrap"><table class="traffic-table"><caption>七种模拟情景</caption><thead><tr>
        <th scope="col">情景</th><th scope="col">花费</th><th scope="col">归因订单</th><th scope="col">结算佣金</th><th scope="col">实际净收益</th><th scope="col">模拟建议</th>
      </tr></thead><tbody>${cases.map(({ name, report, review, result }) => `<tr><th scope="row">${html(name)}</th>
        <td>${displayMoney(report?.spend)}</td><td>${report ? report.orders : '—'}</td><td>${displayMoney(report?.commission)}</td>
        <td>${displayMoney(review?.net)}</td><td>${html(result.label)} · ${money(result.spend)}</td></tr>`).join('')}
      </tbody></table></div>
      <p>只有最后一行带模拟随机对照。混合归因成交不等于广告新增订单，模拟对照也不代表已验证的真实效果。</p>
    </details>
    <div class="traffic-demo-charts">${renderTrafficCharts({ actual: frames.at(-1), observations,
      checkpoint: evaluateTrafficStrategy(plan).checkpoint, cap: trafficRisk(plan).maxSpend, simulation: true }, { html, money })}</div>
  </section>`;
}

export function renderTraffic({ task, product, plans, plan, references }, ui) {
  const { html, money, href, options, badge, numberField, icon } = ui;
  const display = (value, format = String) => value == null ? '—' : format(value);
  const signed = (value, format) => display(value, n => (n > 0 ? '+' : '') + format(n));
  const label = (key, entries) => entries.find(item => item[0] === key)?.[1] || '待补';
  const field = (name, title, value, max = 180, placeholder = '') =>
    `<label class="field">${title}<input name="${name}" maxlength="${max}" value="${html(value)}" placeholder="${html(placeholder)}"></label>`;
  const select = (name, title, choices, value) =>
    `<label class="field">${title}<span class="select-wrap"><select name="${name}">${options(choices, value)}</select>${icon('down', 14)}</span></label>`;
  const note = (name, title, value, max = 500, placeholder = '') =>
    `<label class="field">${title}<textarea name="${name}" rows="2" maxlength="${max}" placeholder="${html(placeholder)}">${html(value)}</textarea></label>`;
  const cash = (name, title, value, required) => numberField(name, title, value, { step: '0.01', max: 10_000_000, required });
  const count = (name, title, value, required) => numberField(name, title, value, { step: '1', max: 1_000_000, required });
  const error = '<p class="form-error" role="alert" hidden></p>';
  const submit = title => `<div class="form-actions editor-actions"><button class="button primary" type="submit">${title}</button></div>`;
  const draft = plan || {};
  const asset = draft.asset || { stage: 'pending' };
  const forecast = draft.forecast || {};
  const diagnose = draft.assessment || {};
  const actual = draft.actual;
  const constraints = draft.constraints || {};
  const suggestion = suggestedTrafficCommission(product);
  const verifiedChoices = commissionSources.filter(([key]) =>
    (key !== 'buyin-ad' || suggestion || forecast.commissionEvidence) && (key !== 'legacy' || forecast.commissionSource === 'legacy'));
  const planPicker = `<section class="panel traffic-picker">
    <label class="field">试投卡<span class="select-wrap"><select data-traffic-picker data-id="${html(task.id)}">
    ${options([...plans.map(item => [item.id, item.name]), ['', '新试投卡（未保存）']], plan?.id || '')}</select>${icon('down', 14)}</span></label>
    <span>${plans.length} 张已保存 · 每张卡对应一个素材版本和一轮试投</span>
    ${plan ? `<button class="button secondary small" data-action="new-traffic" data-id="${html(task.id)}">新建试投卡</button>` : ''}
  </section>`;
  const scoreOptions = [['', '未评分'], ['1', '1 · 有明显问题'], ['2', '2 · 部分做到'], ['3', '3 · 表现清楚']];
  const scoreLabel = score => score == null ? '未评分' : label(String(score), scoreOptions);
  const association = references.length ? `<details class="traffic-details"><summary>已采用的对标参考（${references.length}）</summary>
    <ul class="traffic-reference-list">${references.map(item => `<li>${href(item.url, item.title) || html(item.title)}</li>`).join('')}</ul></details>` : '';
  const editor = actual ? `<section class="panel editor-panel">
    <div class="panel-head"><div><h2>本轮试投计划</h2><p>回填后保留原计划和素材版本。新一轮请使用新卡。</p></div>${badge('已回填', 'green')}</div>
    <dl class="results traffic-locked">
      ${[['试投卡', plan.name], ['素材阶段', label(asset.stage, assetStages)], ['素材版本', asset.label || asset.versionId],
        ['目标', plan.goal], ['受众', plan.audience], ['出价方式', plan.bid], ['本轮验证', plan.hypothesis], ['计划归因口径', plan.attribution]]
        .map(([title, val]) => `<div><dt>${title}</dt><dd>${html(val || '—')}</dd></div>`).join('')}
    </dl>
    <div class="fields">
      ${href(asset.url, '打开素材')}
      ${asset.stage !== 'pending' ? `<details class="traffic-details"><summary>查看投前素材诊断</summary>
        <ul class="traffic-reference-list">${trafficDimensions.map(([key, title]) => {
          const item = diagnose.checks?.[key];
          return `<li>${title} · ${asset.stage !== 'video' && key === 'authenticity' ? '待成片' : scoreLabel(item?.score)}
          ${item?.evidence ? `<p>${html(item.evidence)}</p>` : ''}</li>`;
        }).join('')}</ul><p>优先修改项 · ${html(diagnose.priority || '未记录')}</p></details>` : ''}
      ${association}
    </div>
  </section>` : `<form class="panel editor-panel" data-form="traffic-plan" data-id="${html(task.id)}" data-plan-id="${html(plan?.id)}">
    <div class="panel-head"><div><h2>1. 试投计划</h2><p>素材未完成也能先建卡。未知数字留空，不必填 0。</p></div>${plan ? badge('草案已保存', 'green') : ''}</div>
    <div class="fields">
      <label class="field">试投卡名称<input name="name" required maxlength="80" value="${html(draft.name)}" placeholder="例如：收纳盒 · 对比开头 A"></label>
      ${asset.assetId && asset.versionId ? `<p class="traffic-hint">${label(asset.stage, assetStages)} · ${html(asset.label)} ${href(asset.url, '打开已关联素材')}</p>` : `<div class="field-grid">
        ${select('assetStage', '素材阶段', assetStages, asset.stage)}
        ${field('assetLabel', '素材版本或占位名称', asset.label, 120, '例如：开头 A · v1')}
      </div>
      <label class="field">素材链接（可选）<input name="assetUrl" type="url" maxlength="600" value="${html(asset.url)}"></label>`}
      <div class="field-grid">
        ${field('goal', '投放目标', draft.goal, 180, '例如：验证有效成交成本')}
        ${field('audience', '目标人群', draft.audience)}
        ${field('bid', '出价方式或目标', draft.bid, 120)}
        ${field('attribution', '计划归因口径', draft.attribution, 100, '例如：后台商品归因成交')}
        ${select('forecastOrderBasis', '预计订单范围', trafficOrderBases, forecast.orderBasis)}
      </div>
      ${note('hypothesis', '本轮只验证一个假设', draft.hypothesis, 240, '例如：开头就给整理前后对比，能否带来更多成交？')}
      ${association}
      <details class="traffic-details"${asset.stage !== 'pending' ? ' open' : ''}><summary>人工素材诊断（可选）</summary>
        <p>评分只用于修改素材，不预测转化。评分时附台词、时间点或画面证据。</p>
        <p data-traffic-pending${asset.stage !== 'pending' ? ' hidden' : ''}>切换到「脚本预检」或「成片诊断」后可记录证据。脚本阶段不评价真人感。</p>
        <div class="traffic-checks">
          ${trafficDimensions.map(([key, title]) => {
            const item = diagnose.checks?.[key];
            const stageRequired = key === 'authenticity' ? 'video' : 'script video';
            const enabled = stageRequired.split(' ').includes(asset.stage);
            return `<fieldset class="traffic-check" data-traffic-stage="${stageRequired}"${enabled ? '' : ' hidden disabled'}>
              <legend>${title}</legend>${select(`score-${key}`, '评分', scoreOptions, String(item?.score ?? ''))}
              ${note(`evidence-${key}`, '证据', item?.evidence, 500, '例如：0:02 仍未出现产品或使用场景')}</fieldset>`;
          }).join('')}
        </div>
        <fieldset class="traffic-check" data-traffic-stage="script video"${asset.stage === 'pending' ? ' hidden disabled' : ''}>
          ${note('priority', '唯一优先修改项', diagnose.priority)}</fieldset>
      </details>
      <h3 class="traffic-divider">2. 预算假设</h3>
      <div class="field-grid">
        ${cash('budget', '预算上限（元）', forecast.budget)}
        ${cash('cost', forecast.accountingVersion !== 2 && plan ? '本轮固定成本（原其他成本，请复核）' : '本轮新增固定成本（没有填 0）', forecast.cost)}
        ${cash('unitCost', '每笔支付订单变动成本（没有填 0）', forecast.unitCost)}
        ${cash('commission', '退款前单笔佣金（元）', forecast.commission)}
        ${numberField('refund', '预计退款率（%）', forecast.refund, { step: '0.01', max: 100 })}
        ${select('commissionSource', '佣金来源', [['', '待核验'], ...verifiedChoices], forecast.commissionSource)}
        ${field('commissionNote', '佣金依据或备注', forecast.commissionNote, 240)}
      </div>
      ${suggestion ? `<div class="traffic-hint"><span>百应观察价 ${money(suggestion.price)} × 广告佣金率 ${suggestion.rate}% ≈ ${money(suggestion.amount)}/单，投前仍需核验。</span>
        <button class="button secondary small" type="button" data-action="traffic-commission" data-id="${html(task.id)}">填入估算</button></div>` :
        '<p class="traffic-hint">没有明确的百应广告佣金。页面佣金不会自动带入。</p>'}
      <div class="traffic-triplet">
        ${trafficScenarios.map(([key, title]) => count(key, `${title}订单数`, forecast.orders?.[key])).join('')}
      </div>
      <details class="traffic-details"${constraints.unit || Number.isFinite(constraints.lossCap) ? ' open' : ''}><summary>试投资格与风险边界</summary>
        <p>按你实际能控制预算的层级填写。没有数据可先留空。</p>
        <div class="field-grid">
          ${select('readiness', '投放条件', trafficReadiness, constraints.readiness)}
          ${select('controlUnit', '预算可控制到', trafficUnits, constraints.unit)}
          ${cash('minSpend', '最小可执行花费（元）', constraints.minSpend)}
          ${cash('lossCap', '本轮最大可承受亏损（元）', constraints.lossCap)}
        </div></details>
      ${error}
    </div>
    ${submit('保存试投卡并测算')}
  </form>`;

  const projection = plan ? forecastTraffic(forecast) : null;
  const risk = plan ? trafficRisk(plan) : null;
  const strategy = plan ? evaluateTrafficStrategy(plan) : null;
  const strategySection = `<section class="panel traffic-results traffic-after" data-traffic-strategy>
    <div class="panel-head"><div><h2>通用投流建议</h2><p>仅按单卡估算，实际分配以首页今日建议为准</p></div>
    ${strategy ? badge(strategy.mode === 'demo' ? '演示 · 不用于实投' : strategy.version, 'muted') : ''}</div>
    ${strategy ? `<dl class="results">
      <div><dt>建议动作</dt><dd>${html(strategy.label)}</dd></div>
      <div><dt>建议新增广告费</dt><dd>${money(strategy.spend)}</dd></div>
      <div><dt>依据</dt><dd>${html(strategy.reason)}</dd></div>
      <div><dt>下次判断条件</dt><dd>${html(strategy.next)}</dd></div>
    </dl>` : '<p class="panel-note">先保存一张试投卡，再生成建议。</p>'}
  </section>`;
  const result = `<section class="panel traffic-results" data-traffic-result>
    <div class="panel-head"><div><h2>测算结果</h2><p>按本卡已保存的预算上限和假设计算</p></div></div>
    ${projection ? `<dl class="results">
      <div><dt>预算上限</dt><dd>${money(forecast.budget)}</dd></div>
      <div><dt>保本至少需要</dt><dd>${projection.breakEvenOrders === null ? '无法保本' : `${projection.breakEvenOrders} 单`}</dd></div>
      <div><dt>每笔支付订单净贡献（期望）</dt><dd>${money(projection.netPerOrder)}</dd></div>
      <div><dt>佣金口径</dt><dd>${label(forecast.commissionSource, commissionSources)}</dd></div>
    </dl>
    ${forecast.commissionEvidence ? `<p class="panel-note">保存时的百应依据 · 观察价 ${money(forecast.commissionEvidence.price)} × ${forecast.commissionEvidence.rate}%</p>` : ''}
    ${forecast.commissionNote ? `<p class="panel-note">佣金备注 · ${html(forecast.commissionNote)}</p>` : ''}
    <div class="traffic-table-wrap"><table class="traffic-table"><caption>三档试投情景</caption><thead><tr><th scope="col">指标</th>${projection.scenarios.map(item => `<th scope="col">${item.title}</th>`).join('')}</tr></thead><tbody>
      ${[['预计订单', 'orders', String], ['预计结算佣金', 'settlement', money], ['预计净收益', 'net', money], ['预计获客成本', 'cpa', money], ['保本获客成本', 'breakEvenCpa', n => n < 0 ? '无法保本' : money(n)]].map(([title, key, format]) =>
        `<tr><th scope="row">${title}</th>${projection.scenarios.map(item => `<td class="${key === 'net' && item.net != null ? item.net < 0 ? 'negative' : 'positive' : ''}">${display(item[key], format)}</td>`).join('')}</tr>`).join('')}
    </tbody></table></div>`
    : '<p class="panel-note">保存预算、固定成本、单笔变动成本、退款率和佣金后可看保本单量。</p>'}
    ${risk ? `<p class="panel-note">零成交时可承担的广告费上限 · ${money(risk.maxSpend)}。${risk.feasible ? '风险额度可覆盖最小可执行花费，但这不是投放建议。' : '尚不满足起投测算条件，请检查单笔净贡献、控制层级、起投金额和亏损上限。'}</p>` : ''}
    <p class="calculation-note">${plan && forecast.accountingVersion !== 2 ? '旧卡按原算法显示，未拆分单笔变动成本，不用于策略决策。' : '预计结算佣金扣除退款。每笔支付订单都计入变动成本，净收益再扣除本轮固定成本和广告费。未知数字不按 0 计算。'}</p>
    ${plan ? '<a class="button subtle small traffic-jump" href="#traffic-actual" data-action="jump-traffic">跳到投后回填</a>' : ''}
  </section>`;

  const performance = reviewTraffic(draft);
  const actualForm = plan ? `<div class="editor-layout traffic-after" id="traffic-actual" tabindex="-1">
    <form class="panel editor-panel" data-form="traffic-actual" data-id="${html(task.id)}" data-plan-id="${html(plan.id)}">
      <div class="panel-head"><div><h2>3. 投后回填</h2><p>手工填写同一素材、同一试投轮次的数据，不会操作广告账户。</p></div>
      ${actual ? badge(label(actual.source, actualSources), actual.source === 'demo' ? 'muted' : 'green') : ''}</div>
      <div class="fields">
        <div class="field-grid">
          ${select('source', '数据来源', [['', '请选择'], ...actualSources], actual?.source)}
          ${field('planId', '平台计划 ID（可选）', actual?.planId, 80)}
          <label class="field">统计开始日期<input type="date" name="from" required value="${html(actual?.from)}"></label>
          <label class="field">统计结束日期<input type="date" name="to" required value="${html(actual?.to)}"></label>
          ${field('attribution', '实绩归因口径', actual?.attribution ?? draft.attribution, 100)}
          ${select('orderBasis', '实绩订单范围', trafficOrderBases, actual?.orderBasis)}
          ${select('maturity', '转化回传状态', trafficMaturities, actual?.maturity)}
          ${cash('spend', '实际消耗（元）', actual?.spend, true)}
          ${count('orders', '实际归因订单数', actual?.orders, true)}
          ${count('refunds', '实际退款订单数', actual?.refunds)}
          ${cash('gmv', '归因成交额（元）', actual?.gmv)}
          ${cash('cost', '实际其他成本（没有请填 0）', actual?.cost)}
          ${select('settled', '佣金结算状态', [['no', '待结算或尚不完整'], ['yes', '已结算']], actual?.settled ? 'yes' : 'no')}
          ${cash('commission', '实际结算佣金（元）', actual?.commission)}
        </div>
        ${asset.stage === 'video' ? `<details class="traffic-details"${actual?.videoMetrics ? ' open' : ''}><summary>单视频图表数据（可选）</summary>
          <p>消耗和日期使用上面的字段，请只填这条成片的累计窗口。逐级包含指各阶段都来自同一批流量、后一步是前一步的子集。</p>
          <div class="field-grid">
            ${select('videoScope', '报表只覆盖这条视频', [['', '未确认'], ['yes', '已确认']], actual?.videoMetrics ? 'yes' : '')}
            ${select('videoNested', '漏斗是否逐级包含', [['', '未知或不是'], ['yes', '是']], actual?.videoMetrics?.nested ? 'yes' : '')}
            ${videoFunnelStages.map(([key, title]) => numberField(`video-${key}`, `${title}计数`,
              actual?.videoMetrics?.counts?.[key], { step: '1', max: 1_000_000, min: 0 })).join('')}
          </div></details>` : ''}
        <details class="traffic-details"${actual?.lift ? ' open' : ''}><summary>增量验证（有对照数据才填）</summary>
          <div class="field-grid">
            ${select('liftMethod', '对照方式', trafficLiftMethods, actual?.lift?.method)}
            ${numberField('incrementalOrders', '估计新增订单（可为负）', actual?.lift?.orders, { min: -1_000_000, max: 1_000_000 })}
          </div>
          ${note('liftNote', '对照组、时间及估计依据', actual?.lift?.note, 300)}
        </details>
        <details class="traffic-details"${actual?.nextTier ? ' open' : ''}><summary>下一档证据（可选）</summary>
          <p>只填写与这笔追加预算对应的独立证据，不把当前一档按比例放大。</p>
          <div class="field-grid">
            ${cash('tierSpend', '下一档广告费（元）', actual?.nextTier?.spend)}
            ${cash('tierCost', '下一档新增固定成本（元）', actual?.nextTier?.cost)}
            ${numberField('tierLower', '下一档增量订单保守下限', actual?.nextTier?.ordersLower, { step: '0.01', max: 1_000_000 })}
            ${select('tierMethod', '下一档对照方式', trafficLiftMethods, actual?.nextTier?.method)}
          </div>
          ${note('tierEvidence', '该预算档位的对照和下限依据', actual?.nextTier?.evidence, 300)}
        </details>
        ${select('decision', '本轮人工结论', trafficDecisions, actual?.decision)}
        ${note('notes', '复盘依据与下一轮调整', actual?.notes, 600)}
        <p class="traffic-hint">首次回填后锁定本轮的投前假设。回填数据可继续更新。</p>
        ${error}
      </div>${submit('保存回填并复盘')}
    </form>
    <section class="panel traffic-results" data-traffic-review>
      <div class="panel-head"><div><h2>实绩与偏差</h2><p>平台成交额与达人结算分别展示</p></div></div>
      ${performance ? `<dl class="results">
        ${[['实际单笔获客成本', display(performance.cpa, money)], ['实际退款率', display(performance.refundRate, n => `${n.toFixed(2)}%`)],
          ['成交额 ÷ 消耗', display(performance.gmvRoi, n => `${n.toFixed(2)} 倍`)], ['达人实际净收益', display(performance.net, money)],
          ['消耗较预算上限', signed(performance.spendDelta, money)], ['订单较基准', signed(performance.orderDelta, String)],
          ['净收益较基准', signed(performance.netDelta, money)], ['人工结论', label(actual.decision || '', trafficDecisions)]]
          .map(([title, value]) => `<div><dt>${title}</dt><dd>${value}</dd></div>`).join('')}
      </dl>
      ${!performance.comparable ? '<p class="panel-note">归因口径或订单范围未对齐，或转化回传未确认完整，暂不比较预测偏差。</p>' : ''}
      ${actual.lift ? `<p class="panel-note">增量订单估计 · ${html(actual.lift.orders)} 单 · ${label(actual.lift.method, trafficLiftMethods)}。独立记录，不替代归因订单或结算结果。</p>` : ''}
      ${performance.net === null ? '<p class="panel-note">佣金待结算或其他成本未填，暂不计算实际净收益。</p>' : ''}
      ${actual.source === 'demo' ? '<p class="calculation-note">本卡回填的是演示数据，结论不代表真实投放表现。</p>' : ''}`
      : '<p class="panel-note">回填后显示实绩和偏差。样本量或结算不足时，可先记录为继续观察。</p>'}
    </section>
  </div>` : '';
  return planPicker + `<div class="editor-layout">${editor}${result}</div>` + strategySection + actualForm +
    (plan ? renderTrafficCharts({ plan, plans, observations: plan.observations, actual, checkpoint: strategy?.checkpoint, cap: risk?.maxSpend }, ui) : '') +
    renderTrafficSimulation(ui);
}
