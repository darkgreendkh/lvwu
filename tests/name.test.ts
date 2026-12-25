import { describe, expect, it } from 'vitest';
// @ts-expect-error Node's types are not installed; only this test reads files.
import { readFileSync } from 'node:fs';
import { loadSettings } from '../src/settings';

const read = (file: string): string => readFileSync(file, 'utf8') as string;

describe('the name', () => {
  it('is called 綠屋 wherever a name is shown', () => {
    for (const file of ['index.html', 'README.md', 'src/ui/Hud.ts', 'src/ui/Photo.ts']) { expect(read(file), file).toContain('綠屋'); expect(read(file), file).not.toContain('湖边木屋'); }
  });

  it('still finds the settings kept under the old name', () => {
    const kept = JSON.stringify({ volume: 0.35 });
    expect(loadSettings(() => ({ getItem: (key: string) => (key === 'lvwu.settings' ? kept : null), setItem: () => undefined })).volume).toBe(0.35);
  });

  it('carves both characters from the credited font', () => {
    const sign = JSON.parse(read('layout/sign.json')) as { font: string; unitsPerEm: number; glyphs: Record<string, [number, number, number][][]> };
    expect(sign.unitsPerEm).toBe(1000); expect(Object.keys(sign.glyphs)).toEqual(['綠', '屋']);
    expect(sign.glyphs['綠']).toHaveLength(7); expect(sign.glyphs['屋']).toHaveLength(3);
    for (const outline of Object.values(sign.glyphs).flat()) { expect(outline.length).toBeGreaterThan(4); for (const [x, y, on] of outline) { expect(x).toBeGreaterThan(-50); expect(x).toBeLessThan(1050); expect(Math.abs(y - 380)).toBeLessThan(560); expect([0, 1]).toContain(on); } }
    expect(sign.font).toContain('LXGW WenKai'); expect(read('assets/CREDITS.md')).toContain('LXGW WenKai'); expect(read('assets/CREDITS.md')).toContain('OFL');
  });
});
