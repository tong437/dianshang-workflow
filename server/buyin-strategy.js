import {creativePotential} from '../dist/creative-potential.js';

export const productionLabels = {
  ready: '有图可试排',
  needs_material: '补素材后可做',
  deferred: '本轮暂缓'
};

const demonstrations = [
  {
    terms: /垃圾袋|抽绳袋/,
    sceneMatch: '家务 清洁 厨房 租房 宿舍'
  },
  {
    terms: /收纳盒|收纳筐|整理箱|置物架/,
    sceneMatch: '收纳 家居 桌面 租房 宿舍'
  },
  {
    terms: /纸巾|手帕纸|湿巾|抽纸|卷纸|卫生纸/,
    sceneMatch: '家居 家务 清洁 通勤 宿舍'
  },
  {
    terms: /零食|饼干|坚果|果干|咖啡|冲饮|早餐食品/,
    sceneMatch: '办公室 零食 早餐 通勤'
  },
  {
    terms: /保温杯|水杯|随行杯|便当盒|餐盒|文件夹|笔袋|数据线|充电线/,
    sceneMatch: '办公 通勤 学生 宿舍 旅行'
  }
];

const consumables = /纸巾|手帕纸|湿巾|抽纸|卷纸|卫生纸|清洁剂|垃圾袋|洗衣液|替换装|消耗品|冲饮|零食|宠物粮/;
const durableGoods = /收纳盒|收纳筐|整理箱|置物架|保温杯|露营灯|家具/;
const physicalClaims = /防漏|不漏|不渗|防水|吸水|湿水不破|承重|耐磨|去污|除菌|灭菌|妆效|持妆|防晒/;
const highFidelity = /试穿|上身|上脚|上脸|粉底|口红|服装|连衣裙|羽绒服|鞋靴|机械|发动机/;

function videoProduction(card,creative) {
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
    seconds:35,templateId:creative.templateId,
    materials,
    risk
  };
}

export function evaluateBuyinStrategy(card, plan) {
  const creative = creativePotential(card);
  const production = videoProduction(card, creative);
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
  return { production, creative, appeal, replenishment, audience };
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
