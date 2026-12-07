export const productionLabels = {
  ready: '现有素材可做',
  needs_material: '补素材后可做',
  deferred: '本轮暂缓'
};

const demonstrations = [
  {
    terms: /垃圾袋|抽绳袋/,
    pitch: '家居清理和收纳场景',
    scenes: ['用 AI 生成厨房或桌面清理场景', '叠加商品原图，介绍包装与适用场景', '保留真实包装，说明规格'],
    sceneMatch: '家务 清洁 厨房 租房 宿舍'
  },
  {
    terms: /收纳盒|收纳筐|整理箱|置物架/,
    pitch: '把同类物件集中收纳',
    scenes: ['用 AI 生成待收纳的桌面场景', '叠加商品原图，示意分类摆放', '保留商品原图，说明放置位置'],
    sceneMatch: '收纳 家居 桌面 租房 宿舍'
  },
  {
    terms: /纸巾|手帕纸|湿巾|抽纸|卷纸|卫生纸/,
    pitch: '从日常取用场景介绍商品',
    scenes: ['用 AI 生成桌面或随身收纳场景', '叠加商品原图，介绍包装与取用场景', '用原图和已核实的信息收尾'],
    sceneMatch: '家居 家务 清洁 通勤 宿舍'
  },
  {
    terms: /零食|饼干|坚果|果干|咖啡|冲饮|早餐食品/,
    pitch: '从一个具体食用场景介绍包装与份量',
    scenes: ['用 AI 生成办公桌、通勤包或早餐场景', '叠加食品原图，展示可核对的包装与规格', '用原图说明适合携带或分装的场景'],
    sceneMatch: '办公室 零食 早餐 通勤'
  },
  {
    terms: /保温杯|水杯|随行杯|便当盒|餐盒|文件夹|笔袋|数据线|充电线/,
    pitch: '展示商品在日常随身场景中的用途',
    scenes: ['用 AI 生成办公、出行或学习场景', '叠加商品原图，切换已核实的外观细节', '保留商品原图，介绍可核对的规格和用途'],
    sceneMatch: '办公 通勤 学生 宿舍 旅行'
  }
];

const consumables = /纸巾|手帕纸|湿巾|抽纸|卷纸|卫生纸|清洁剂|垃圾袋|洗衣液|替换装|消耗品|冲饮|零食|宠物粮/;
const durableGoods = /收纳盒|收纳筐|整理箱|置物架|保温杯|露营灯|家具/;
const physicalClaims = /防漏|不漏|不渗|防水|吸水|湿水不破|承重|耐磨|去污|除菌|灭菌|妆效|持妆|防晒/;
const highFidelity = /试穿|上身|上脚|上脸|粉底|口红|服装|连衣裙|羽绒服|鞋靴|机械|发动机/;

function videoProduction(card) {
  const demonstration = demonstrations.find(item => item.terms.test(card.title));
  const claim = card.title.match(physicalClaims)?.[0];
  const complex = highFidelity.test(card.title);
  const status = !demonstration && (claim || complex) ? 'deferred' :
    demonstration && card.imageUrl ? 'ready' : 'needs_material';
  const materials = [
    ...(!card.imageUrl ? ['清晰的商品主图'] : []),
    ...(!demonstration ? ['能核对外观和使用方式的详情图或商品视频'] : []),
    ...(complex ? ['真实试穿、上脸或操作素材，按商品实际用途选择'] : [])
  ];
  const risk = claim ? `若主打「${claim}」，需要对应真实演示素材。当前方案以使用场景和原图为主。` :
    complex ? '外观或使用效果需要可核对的商品素材。' : '把商品原图保留在画面上，生成场景时避免改动包装和结构。';
  return {
    status,
    label: productionLabels[status],
    pitch: demonstration?.pitch || '展示商品原貌与已核实的用途',
    scenes: demonstration?.scenes || ['用 AI 生成与用途对应的场景', '叠加商品原图或已核实的视频片段', '用真实商品素材说明可核对的信息'],
    materials,
    risk
  };
}

export function evaluateBuyinStrategy(card, plan) {
  const production = videoProduction(card);
  const sceneMatch = demonstrations.find(item => item.terms.test(card.title))?.sceneMatch || '';
  const terms = (plan.audience || '').match(/[\p{L}\p{N}]+/gu)?.filter(term => term.length >= 2) || [];
  const audienceMatch = terms.find(term => `${card.title} ${sceneMatch}`.includes(term));
  const replenishment = consumables.test(card.title)
    ? { level: 'high', label: '复购潜力较高', detail: '消耗类商品，补货周期取决于规格和使用频率。' }
    : durableGoods.test(card.title)
      ? { level: 'low', label: '复购潜力较低', detail: '主要满足长期使用或新增场景。' }
      : { level: 'unknown', label: '复购潜力待验证', detail: '需要规格、用量或回购数据。' };
  const audience = audienceMatch
    ? { matched: true, label: '命中账号画像', detail: `手动画像中的「${audienceMatch}」与商品或使用场景吻合。` }
    : { matched: false, label: '受众匹配待验证', detail: terms.length ? '当前画像与已知使用场景没有明确交集。' : '尚未填写账号粉丝兴趣或常见场景。' };
  const byId = card.productId && plan.videoEvidence?.find(item => item.productId === card.productId);
  const byTitle = plan.videoEvidence?.find(item => item.title === card.title &&
    (item.shop ? item.shop === card.shop : !item.productId));
  const evidence = byId || byTitle;
  const appeal = evidence?.samples >= 2
    ? { score: Math.min(1, evidence.median / 0.1), label: '已有对标互动数据',
      detail: `${evidence.samples} 个对标作品，公开互动率中位数 ${(evidence.median * 100).toFixed(1)}%。` }
    : { score: null, label: '内容吸引力待验证', detail: '需要至少两个带播放和互动数据的同商品对标作品。' };
  return { production, appeal, replenishment, audience };
}

// The workbench only submits numeric metrics for references already linked to a product task.
export function readVideoEvidence(input) {
  if (!Array.isArray(input)) return [];
  return input.slice(0, 80).flatMap(item => {
    if (typeof item?.title !== 'string' || !Array.isArray(item.samples)) return [];
    const seen = new Set();
    const samples = [];
    for (const sample of item.samples.slice(0, 12)) {
      if (typeof sample?.id !== 'string' || !sample.id || seen.has(sample.id) ||
          !Number.isFinite(sample.views) || sample.views <= 0 ||
          !Number.isFinite(sample.interactions) || sample.interactions < 0) continue;
      seen.add(sample.id);
      samples.push(Math.min(1, sample.interactions / sample.views));
    }
    if (samples.length < 2) return [];
    samples.sort((a, b) => a - b);
    const middle = Math.floor(samples.length / 2);
    const median = (samples[middle] + samples[Math.floor((samples.length - 1) / 2)]) / 2;
    return [{ title: item.title.slice(0, 300), shop: typeof item.shop === 'string' ? item.shop.slice(0, 120) : '',
      productId: typeof item.productId === 'string' ? item.productId.slice(0, 30) : '', samples: samples.length, median }];
  });
}
