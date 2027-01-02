import {ideas, productFormat} from './studio.js';
import {productClues} from './material-choice.js';

// These describe purchase situations, never measured customer demographics.
const situations = [
  [/悬挂抽纸|挂式抽纸|抽纸|纸巾/, '家庭日用品采购者、租房用户', '经常在洗手后取纸，在意取用是否顺手、补货是否方便。', '洗手台旁擦手、餐桌清洁', '每包多少抽，放在哪里取用方便？'],
  [/收纳盒|收纳架/, '小户型住户、宿舍学生', '桌面空间有限，希望小物分区后能快速找到。', '书桌整理、柜内分区', '外尺寸和内部空间够用吗？'],
  [/收纳袋|压缩袋/, '换季整理衣物的家庭、旅行者', '柜子或行李箱空间有限，关心能装多少、如何封口。', '换季收衣、出行打包', '需要另配抽气工具吗？'],
  [/手电筒|露营灯/, '夜间出行者、露营用户', '天黑后需要看清近处物件，关心照明范围和供电方式。', '帐篷内找物、营地照明', '如何供电，能照多大范围？'],
  [/随行杯|保温杯/, '日常通勤者、学生', '常带水出门，关心容量、杯身尺寸和清洗难度。', '通勤携带、工位饮水', '能放进背包侧袋吗？'],
  [/修剪器|洗衣液/, '负责日常衣物护理的人', '希望常穿的衣物容易打理，担心处理不当损伤面料。', '换季整理、日常衣物护理', '哪些面料可以使用？'],
  [/手机壳/, '换新机或更换保护壳的用户', '在意镜头开孔和按键位置，担心买错型号。'],
  [/针织帽|手套|马甲/, '冬季通勤者、户外活动人群', '早晚出行需要搭配衣物，关心材质、尺码和配色。','冬季通勤、户外散步','如何选择合适的尺码？'],
  [/护手油|手部精粹油|面膜/, '有日常护理习惯的人', '希望把护理融入日常作息，在意使用步骤和肤感。','晚间居家护理','成分和使用方法是什么？'],
  [/锅底|清洁剂/, '经常下厨的家庭用户', '清洁前想先确认材质是否适用，避免损伤表面。','厨房清洁','适用哪些材质？'],
  [/西梅干|坚果|猫耳朵.*零食|老面猫耳朵|咖啡/, '办公室人群、零食采购者', '想在工作间隙吃喝一点，关心口味、份量和分装方式。','工位休息、下午茶','每份多少，便于分装吗？']
];

function titleFeatures(name, type) {
  const title = name.replace(/【[^】]*】/g, '').trim() || name;
  const attributes = title.match(/双面针织帽|触屏手套|强光迷你手电筒|手电筒|便携|随身|应急照明|香氛护手油|手部精粹油|手机壳|软壳|大孔|锅底|不锈钢|清洁剂|老面猫耳朵|西梅干|悬挂抽纸|无香|线条小狗|透明|叠放|折叠|分格|真空压缩|\d+(?:\.\d+)?\s*(?:ml|毫升|抽|件装|片装|g\b|克)/gi) || [];
  if (attributes.length < 2) return title;
  return [...new Set([...(title.includes(type) && !attributes.some(a=>a.includes(type)) ? [type] : []), ...attributes])].join(' · ');
}

function imageEvidence(images) {
  const clues = productClues(images);
  const key = text => text.toLowerCase().replace(/\s/g,'').replace('毫升','ml');
  const contexts = new Map();
  for (const {profile, id, name} of images) {
    const spec = profile?.spec;
    if (spec && !profile.multi && /^(?:\d+(?:\.\d+)?(?:抽|粒装|片装|件装|ml|毫升)|[a-z]{1,6}-\d{3,8})$/i.test(spec)
        && !clues.some(c=>key(c.text)===key(spec))) {
      clues.push({text:spec, id, name});
    }
    for (const word of profile?.words || []) {
      if (/非|不适|禁止|不可|不能|勿用/.test(word)) continue;
      for (const text of word.match(/宿舍|厨房|浴室|洗手台|办公室|车内|露营|通勤|旅行|书桌|客厅/g) || []) {
        if (!contexts.has(text)) contexts.set(text, {text, id, name});
      }
    }
  }
  return {clues:clues.slice(0,8), contexts:[...contexts.values()].slice(0,3)};
}

export function assessProduct(product, assets = []) {
  const images = assets.filter(a => a.kind === 'image' && !a.conflict && !a.alternate);
  const {clues, contexts} = imageEvidence(images);
  const format = productFormat(product.name);
  const info = ideas(product);
  const match = situations.find(([pattern]) => pattern.test(product.name));
  const scene = format?.scene || match?.[3] || (info.scene === '日常使用' ? '' : info.scene);
  return {
    feature: titleFeatures(product.name, info.type),
    audience: match?.[1] || '',
    persona: match?.[2] || '',
    scene: [scene, ...contexts.map(c=>c.text).filter(c => !scene.includes(c))].filter(Boolean).join('、'),
    question: format?.question || match?.[4] || '',
    clues, contexts, imageCount: images.length
  };
}

// Old profiles have no source metadata. Keep every non-empty legacy entry.
export function profileEntry(saved, key, assessment) {
  const suggestion = assessment[key].slice(0,280);
  const manual = saved.manualFields?.includes(key) ?? Boolean(saved[key]?.trim());
  return {suggestion, manual, value: manual ? saved[key] ?? '' : suggestion};
}
