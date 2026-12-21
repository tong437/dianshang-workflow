const plain = value => typeof value==='string' ? value.replace(/[<>\[\]\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim() : '';
export const deepseekConfigured = () => Boolean(process.env.DEEPSEEK_API_KEY?.trim());

export async function assistVideoPlan(draft, { key = process.env.DEEPSEEK_API_KEY?.trim(), transport = fetch } = {}) {
  if (!key) return { provider: 'local', message: '未配置 DeepSeek，使用本地编排。' };
  const { structure, plan, facts } = draft;
  if (structure.source === 'title') return { provider: 'local', message: '只有标题，不调用 DeepSeek 模拟原片结构。' };
  if (structure.source === 'cuts' || ['ocr','analysis'].includes(structure.source) && !structure.beats.some(beat=>beat.role!=='other')) {
    return { provider: 'local', message: '未识别可用的讲解角色，不调用 DeepSeek 猜测原片内容。' };
  }
  // Send evidence roles and timing, not footage, account links, reference dialogue or source attachments.
  const context = {
    product:plan.productLabel, facts:facts.map(f=>f.text),
    beats:structure.beats.slice(0,40).map(({role,start,end,weight})=>({role,start,end,weight})),
    timing:plan.timing,
    scenes:Object.fromEntries(Object.entries(plan.shots).map(([id,s])=>[id,{ narration:s.narration, technique:s.technique }]))
  };
  try {
    const res=await transport('https://api.deepseek.com/chat/completions',{method:'POST',
      headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
      signal:AbortSignal.timeout(28_000),
      body:JSON.stringify({model:'deepseek-flash',thinking:{type:'disabled'},max_tokens:1200,temperature:0.3,response_format:{type:'json_object'},
        messages:[{role:'system',content:'你是中文电商分镜编辑。只输出 JSON：{"shots":{"hookA":{"narration":"","guide":""},"hookB":{},"middle":{},"close":{}}}。按给定角色改写，开头最多18字，正文和收尾最多36字，guide最多90字。只借参考分段结构；商品事实只能照用已给事实。不要增加规格、销量、优惠、实测、成分或功效。没有实拍不可声称看到了动作。A/B 分别用不同切入方法，均说清商品。不要原样复制输入参考。'},
          {role:'user',content:JSON.stringify(context)}]})});
    if(!res.ok) return {provider:'local',message:'DeepSeek 请求未成功，已用本地编排（HTTP '+res.status+'）。'};
    const response=await res.json();
    const edits=JSON.parse(response.choices?.[0]?.message?.content || '{}')?.shots;
    if(!edits || typeof edits!=='object') throw new Error('invalid output');
    let accepted=0;
    for (const [id, shot] of Object.entries(plan.shots)) {
      const next=plain(edits[id]?.narration), guide=plain(edits[id]?.guide);
      const isHook=id.startsWith('hook');
      // Fact-bearing sentences stay verbatim. Creative lines cannot silently add quantification.
      const factLocked=facts.some(f=>f.text===shot.narration);
      const identityWords=[plan.productLabel.slice(0,4),plan.subject].filter(Boolean);
      const safe=!/[0-9%％¥￥]|一包|一箱|[一二三四五六七八九十百]+(?:提|层|抽|倍)|全网|最低|实测有效|耐撕|不掉屑|无香|无添加/.test(next);
      if (!factLocked && next && safe && [...next].length<=(isHook ? 18 : 36) &&
          (!isHook || identityWords.some(word=>next.includes(word))) &&
          (!isHook || !['hookA','hookB'].some(other=>other!==id && plan.shots[other].narration===next))) {
        shot.caption=shot.narration=next; accepted++;
      }
      if(guide && guide.length<=90) shot.directorSuggestion=guide;
    }
    return accepted ? {provider:'deepseek',message:'DeepSeek 已辅助改写；已核对事实保留原文，请在分镜页审稿。'}
      : {provider:'local',message:'DeepSeek 文案未通过长度或事实校验，保留本地文案。'};
  } catch {
    return { provider:'local',message:'DeepSeek 超时或返回格式异常，已保留本地分镜。' };
  }
}
