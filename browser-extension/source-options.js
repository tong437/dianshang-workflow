export const sourceCategories = ['全部', '服饰内衣', '美妆', '食品饮料', '个护家清', '鞋靴箱包', '钟表配饰', '母婴宠物',
  '图书教育', '智能家居', '3C数码家电', '运动户外', '鲜花园艺', '玩具乐器', '生鲜', '虚拟充值',
  '本地生活', '珠宝文玩', '滋补保健', '酒类', '原料包装'];
export const sourceBoards = ['爆款榜', '趋势榜', '带货榜', '常销榜'];
export const sourcePeriods = ['实时', '昨日', '近7日', '近30日'];
export const sourceGenres = ['不限体裁', '短视频', '直播', '橱窗', '图文'];
export const validSubcategory = value => typeof value === 'string' &&
  /^(?:[\p{L}\p{N}/、&（）()· -]{1,24})?$/u.test(value) &&
  !/添加|关注|取消|选品车|橱窗|删除|确认|提交|支付|购买/.test(value);

export const wechatCategories = ['全部', '食品饮料', '茶酒生鲜', '男装女装', '家纺鞋包', '本地生活',
  '日用百货', '美妆护肤', '个护清洁', '运动户外', '数码办公', '母婴玩具', '图书教培', '珠宝钟表', '宠物绿植'];
