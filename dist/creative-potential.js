import {creativeFit,templateById} from './creative-templates.js';
import {creativeScene} from './creative-scenes.js';
import {ideas} from './studio.js';

// Editorial rubric for a listing, independent of platform, sales and engagement.
// Never infer that an image URL is a verified photo or a usable demonstration.
const shape=/双面|两戴|伸缩|螺旋|猫耳朵|悬挂|挂抽|抽绳|折叠|变色|拼装|磁吸|分格|开孔|手机壳|迷你|透明|反光|齿轮|微型/;
const situation=/夜间|夜跑|露营|随身|办公|通勤|洗手台|旅行|宿舍|户外|车载|厨房|锅底|餐桌|卫生间|干湿|冬季|秋冬|桌面|背包|放包/;
const effect=/功效|防漏|不漏|抗菌|除菌|吸水|净白|亮白|美白|减脂|减重|去污|强光|远射|防水|湿水|防晒|修复|防摔|持妆|承重|除垢|去油|防滑|湿强|不易破/;
const contrast=new Set(['torch','hat','case','tissue','snack','pot','bag','organizer']);
const action=new Set(['oil','food','digital','paper','drink','clean','wear','beauty','care','appliance','stationery']);
const hardest=new Set(['torch','clean','pot','bag','appliance']);
const needsReal=new Set(['tissue','snack','food']);
const point=(name,score,max,reason)=>({name,score,max,reason});

export function creativePotential(card){
  const title=String(card.name||card.title||'');
  const fit=creativeFit(title),{kind,ids,recommended}=fit;
  const strong=contrast.has(kind),matched=strong||action.has(kind);
  const visual=title.match(shape)?.[0],scene=title.match(situation)?.[0],claim=title.match(effect)?.[0];
  const image=!!(card.imageUrl||card.imageKey||card.buyinEvidence?.imageUrl||card.buyinEvidence?.imageKey||card.market?.imageUrl||card.market?.imageKey);
  const needsPair=kind==='hat'&&/双面|两戴/.test(title);
  const proof=hardest.has(kind)||claim||needsPair;
  const material=needsPair?'双面图要分别核对，单张图仅能试排基准面。':claim?'「'+claim+'」相关效果需实拍或核实。':fit.proof+'。';
  const points=[
    point('视觉反差',visual&&matched?30:strong?25:visual?20:matched?17:6,30,visual?'标题有「'+visual+'」线索':fit.why),
    point('揭晓关联',strong?25:matched?18:7,25,matched?recommended.name+' · '+fit.why:'暂用通用转场，需补商品自己的反转理由'),
    point('使用情境',scene&&matched?25:matched?17:scene?13:5,25,scene?'可围绕「'+scene+'」设计问题':matched?'可从品类用途切入，具体人群待补':'未找到明确使用场景'),
    point('素材条件',(image?12:0)+(proof?0:needsReal.has(kind)?4:8),20,
      (image?'有主图链接，尚未核图':'待补主图')+'。'+material)
  ];
  const score=points.reduce((sum,p)=>sum+p.score,0);
  const level=score>=75?'high':score>=50?'medium':'low';
  return {score,level,label:{high:'优先试拍',medium:'可尝试',low:'需补线索'}[level],
    points,templateId:recommended.id,templates:ids.map(id=>templateById(id).name),proof:fit.proof};
}

// Build the preview on demand, including for records saved before the new
// templates existed. Do not persist a duplicate full script on every listing.
export function selectionStory(card,seconds=35){
  const name=String(card.name||card.title||'');
  const potential=creativePotential(card);
  const subject=ideas({name}).label.replace(/针织帽.*/,'针织帽').replace(/超韧plus/i,'');
  const scene=creativeScene(name,potential.templateId,{seconds,subject,mode:'product'});
  let start=0;
  const timeline=scene.shots.map(shot=>{
    const from=start;
    start+=shot.duration;
    return {...shot,from,end:start};
  });
  return {potential,seconds,title:scene.title,promise:scene.promise,mechanism:scene.template.mechanism,timeline};
}
