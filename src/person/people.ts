import type { Season } from '../scenes';

/** Whose body one can walk about in. */
export type Who = 'woman' | 'man';
export const PEOPLE: readonly Who[] = ['woman', 'man'];
export const NAMES: Record<Who, string> = { woman: '女', man: '男' };

/** What one does not see through one's own eyes: head and hair. Mirrors, the lake and an eye behind look at this layer too. */
export const HEAD_LAYER = 3;

/** What is worn: short sleeves, a knitted top, a thick jumper with a scarf. */
export type Wear = 'warm' | 'mild' | 'cold';
export const wearOf = (season: Season): Wear => (season === 'summer' ? 'warm' : season === 'winter' ? 'cold' : 'mild');
