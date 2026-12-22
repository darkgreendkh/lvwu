/** Where the number keys take you, and the fixed camera spots for screenshots (`?view=<id>`). Yaw 0 faces north (-Z), 180 the lake. */
export interface View { id: string; name: string; feet: [number, number, number]; yaw: number; pitch?: number }

export const VIEWS: View[] = [
  { id: 'lakeside', name: '湖边', feet: [1.2, 0, 13], yaw: 8, pitch: 6 },
  { id: 'deck', name: '木平台', feet: [-2.5, 0.3, 5], yaw: 195, pitch: -4 },
  { id: 'living', name: '客厅', feet: [-0.6, 0.3, -3.0], yaw: 142, pitch: -6 },
  { id: 'kitchen', name: '餐厨', feet: [-0.9, 0.3, 2.6], yaw: 312, pitch: -8 },
  { id: 'bedroom', name: '卧室', feet: [-1.3, 3.3, -1.2], yaw: 112, pitch: -8 },
  { id: 'study', name: '书房', feet: [0.3, 3.3, 1.5], yaw: 240, pitch: -8 },
  { id: 'bath', name: '卫生间', feet: [1.0, 3.3, -1.5], yaw: 318, pitch: -14 },
  { id: 'terrace', name: '露台', feet: [3.9, 6.3, -0.6], yaw: 125, pitch: -9 },
];

/** Extra spots used only by `?view=`. */
export const STILLS: View[] = [
  { id: 'across', name: '湖对岸', feet: [-2, 0, 56], yaw: 356, pitch: 3 },
  { id: 'forest', name: '林边', feet: [-15, 0, 15], yaw: 236, pitch: 1 },
  { id: 'woods', name: '林中', feet: [-24, 1.1, 12], yaw: 60, pitch: -6 },
  { id: 'path', name: '湖边小路', feet: [18.5, 0, 24], yaw: 78, pitch: -4 },
  { id: 'shore', name: '岸边低头', feet: [9.5, 0, 17.2], yaw: 170, pitch: -24 },
  { id: 'stairs', name: '楼梯', feet: [5.6, 0.3, 1.9], yaw: 352, pitch: 6 },
  { id: 'north', name: '入户门', feet: [-7, 0, -13], yaw: 208, pitch: 6 },
  { id: 'jetty', name: '栈桥', feet: [3, -0.55, 21.5], yaw: 15, pitch: 6 },
  { id: 'fireside', name: '壁炉边', feet: [-0.9, 0.3, 2.3], yaw: 62, pitch: -9 },
  { id: 'dining', name: '餐桌', feet: [1.4, 0.3, 0.0], yaw: 232, pitch: -10 },
  { id: 'sofa', name: '沙发', feet: [-3.4, -0.17, -1.35], yaw: 180, pitch: -3 },
  { id: 'bed', name: '床上', feet: [-3.4, 2.75, -3.9], yaw: 180, pitch: -2 },
  { id: 'bedside', name: '床边', feet: [-1.5, 3.3, 1.2], yaw: 32, pitch: -12 },
  { id: 'desk', name: '书桌', feet: [3.7, 3.3, 1.5], yaw: 172, pitch: -26 },
  { id: 'books', name: '书墙', feet: [2.6, 3.3, 3.5], yaw: 330, pitch: -4 },
  { id: 'vanity', name: '洗手台', feet: [2.0, 3.3, -2.0], yaw: 275, pitch: -12 },
  { id: 'landing', name: '走廊', feet: [0.2, 3.3, -0.16], yaw: 274, pitch: -8 },
  { id: 'worktop', name: '厨房台面', feet: [1.6, 0.3, -3.5], yaw: 335, pitch: -20 },
  { id: 'entry', name: '门厅', feet: [-1.5, 0.3, -2.3], yaw: 8, pitch: -10 },
  { id: 'porch', name: '门廊', feet: [-1.1, 0, -7.6], yaw: 180, pitch: -16 },
  { id: 'ledge', name: '走廊搁板', feet: [2.4, 3.3, -0.55], yaw: 228, pitch: -6 },
  { id: 'flight', name: '楼梯上', feet: [6.55, 1.0, -2.3], yaw: 20, pitch: 6 },
  { id: 'halfway', name: '楼梯平台', feet: [6.4, 1.888, -4.1], yaw: 160, pitch: -4 },
  { id: 'stairtop', name: '二楼楼梯口', feet: [6.3, 3.3, 0.1], yaw: 20, pitch: -12 },
  { id: 'nook', name: '梯下小坐', feet: [4.2, 0.3, 0.4], yaw: 336, pitch: -8 },
  { id: 'tub', name: '浴缸', feet: [3.0, 3.3, -1.5], yaw: 35, pitch: -16 },
  { id: 'awning', name: '遮阳布下', feet: [0, 6.3, 0.6], yaw: 180, pitch: 4 },
  { id: 'hut', name: '顶层小屋', feet: [5.0, 6.3, 0.0], yaw: 330, pitch: -10 },
  { id: 'jetty-end', name: '栈桥尽头', feet: [3, -0.55, 20], yaw: 183, pitch: -30 },
  { id: 'loungers', name: '躺椅', feet: [2.9, 6.3, -0.6], yaw: 142, pitch: -20 },
  { id: 'deck-side', name: '平台西侧', feet: [-1.2, 0.3, 6.6], yaw: 62, pitch: -12 },
  { id: 'pergola', name: '棚架', feet: [-2.0, 6.3, 0.2], yaw: 32, pitch: -4 },
];
