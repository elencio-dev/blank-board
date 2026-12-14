import { describe, expect, it } from 'vitest';
import { createElement } from '../src/core/elements';
import { createEditorStore } from '../src/core/store';
import type { SceneElement } from '../src/core/types';
import { sceneToSvg } from '../src/render/exportScene';

const deps = { measureText: (t: string, s: number) => ({ width: t.length * s * 0.5, height: s * 1.25 }), measureFormula: () => ({ width: 10, height: 10 }) };

describe('a diagram like the reference ones can be built and exported with the editor alone', () => {
  it('rounded labelled boxes, a dashed two-headed arrow with a label, and an icon', () => {
    const store = createEditorStore(deps);
    const make = (type: 'rectangle', x: number, y: number, id: string, label: string) =>
      ({ ...createElement(type, x, y), id, width: 200, height: 80, backgroundColor: '#f4f6fa', roughness: 0, label }) as SceneElement;
    store.setElements([make('rectangle', 0, 0, 'a', 'Gateway de borda\nMosquitto + ponte'), make('rectangle', 400, 0, 'b', 'ASC')]);
    store.select(['a', 'b']);
    store.setCornerRadius(true);
    store.setStyle({ font: 'sans' });

    const arrow = { ...createElement('arrow', 200, 40), id: 'ar', points: [[0, 0], [200, 0]], width: 200, height: 0, roughness: 0, startBinding: { elementId: 'a', side: 'right' }, endBinding: { elementId: 'b', side: 'left' } } as SceneElement;
    store.setElements([...store.getState().elements, arrow]);
    store.select(['ar']);
    store.setStyle({ strokeStyle: 'dashed' });
    store.setArrowHeads('both');
    store.setLabel('ar', 'ESP-NOW');
    store.insertIcon('database', [100, 200]);

    const { svg } = sceneToSvg(store.getState().elements);
    expect(svg).toContain('Gateway de borda');
    expect(svg).toContain('Mosquitto + ponte');
    expect(svg).toContain('ESP-NOW');
    expect(svg).toContain('stroke-dasharray');
    expect(svg).toContain('Arial');
    expect(store.getState().elements.filter((e) => e.type === 'rectangle').every((e) => ((e as { radius?: number }).radius ?? 0) > 0)).toBe(true);
    store.undo();
    store.undo();
    expect(store.getState().elements.some((e) => e.type === 'icon')).toBe(false);
  });
});
