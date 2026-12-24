/** 湖边手记: what somebody who lives here wrote down, two pages at a time. `draw` names a sketch in bookPages.ts, `pressed`: a leaf was left there. */
export interface Page { title?: string; text: string[]; draw?: 'house' | 'duck' | 'fern' | 'cat' | 'boat' | 'moon' | 'kettle' | 'fish' | 'snow' | 'path'; pressed?: boolean }

export const NOTES: Page[] = [
  { title: '湖边手记', text: ['写给以后翻到它的人。', '也写给我自己，免得忘了。'], draw: 'house' },
  { title: '三月 初七', text: ['冰昨天夜里化完了。', '早上推开门，湖面平得像刚擦过的桌子。', '沿着湖走了一圈，鞋湿了，心情很好。'] },
  { title: '四月 雨', text: ['下了一整天的雨。', '坐在沙发上听它落在屋顶，比落在树叶上的声音要圆一些。', '壁炉点着，什么也没做。'] },
  { text: ['林子里的蕨菜冒头了，一夜能长高一指。', '卷着的时候最好看，像还没想好要说什么。'], draw: 'fern' },
  { title: '五月 十九', text: ['野鸭带着邻居回来了，一共五只。', '它们绕着湖慢慢游，总是同一条路。', '走近了会躲，坐着不动，它们就当你是块石头。'], draw: 'duck' },
  { title: '六月 初二', text: ['水浅的地方有一群小鱼。', '影子先动，鱼才动。', '在栈桥边蹲了半个钟头，腿麻了。'], draw: 'fish' },
  { title: '猫', text: ['它自己走来的，没有打过招呼。', '晴天睡在大窗边，天冷了就搬到炉火前。', '夜里在床尾凳上，占得不多，刚好让人伸不直腿。'], draw: 'cat' },
  { title: '七月 廿三', text: ['把小船重新漆了一遍。', '划到湖中间，把桨收起来，四面都是山。', '回头看，屋子只有拇指那么大，灯亮着。'], draw: 'boat' },
  { title: '泡茶', text: ['水要烧到壶自己叫起来。', '叶子放少一点，等它慢慢沉下去。', '第一杯总是太烫，正好用来暖手。'], draw: 'kettle' },
  { title: '八月 十五', text: ['月亮从东边的林子后面上来，', '湖里也有一个。', '在露台上坐到很晚，毯子是潮的。'], draw: 'moon' },
  { title: '十月', text: ['叶子落得比扫得快，后来就不扫了。', '小路全是黄的，踩上去有响声，像有人跟在后面说话。'], draw: 'path' },
  { title: '十二月 初雪', text: ['早上醒来觉得太安静，拉开窗帘才知道下雪了。', '出门走了一圈，回来沿着自己的脚印又走了一遍。'], draw: 'snow' },
  { title: '另外', text: ['山很低，看久了才觉得它高。', '湖很小，走一圈刚好想完一件事。'] },
  { text: ['后面还有很多空白页。', '', '——你也可以写。'] },
];

/** From the study: a small book about what grows and lives round the lake. */
export const FIELD_NOTES: Page[] = [
  { title: '湖畔草木虫鱼', text: ['走路时看见的，', '回来对着书认一认。'], draw: 'fern' },
  { title: '松与桦', text: ['松树把下面的枝条一层层丢掉，只留高处的，所以林子里看得远。', '桦树皮白，夜里也认得出。'], draw: 'path' },
  { title: '蕨', text: ['喜欢阴、喜欢湿，长在石头背后和树脚下。', '春天卷着，夏天摊开，秋天是铁锈色，一场霜就倒了。'] },
  { title: '绿头鸭', text: ['公的头是绿的，脖子上一道白圈；母的一身褐色，藏在草里看不见。', '吃东西时头朝下，尾巴朝天，几秒钟再翻回来。'], draw: 'duck' },
  { title: '湖里的小鱼', text: ['背是深的，肚子是白的：从上看像水底，从下看像天。', '总在浅滩和栈桥旁边，人一走近就散。'], draw: 'fish' },
  { title: '蜻蜓', text: ['能停在半空，也能突然横着走。', '在同一块水面上来回，那是它的地盘。'] },
  { title: '蟋蟀与蛙', text: ['天一黑，蟋蟀先开始，蛙在水边接上。', '走近了就停，站住不动，过一会儿又响。'], draw: 'moon' },
  { title: '雪上的脚印', text: ['一前一后两个并排的是兔子。', '一条直线的是狐狸，或者是我们家那只猫。', '最深、最歪的，是人。'], draw: 'snow' },
  { title: '候鸟', text: ['春秋两季从湖上飞过，排成一个歪歪的“人”字。', '领头的累了会换到后面去。'] },
  { text: ['书页里夹着一片干了的叶子，不记得是哪年的。'], pressed: true },
];
