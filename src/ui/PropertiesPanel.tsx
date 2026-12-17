import type { Align, Axis } from '../core/arrange';
import type { EditorStore } from '../core/store';
import { isCurved } from '../core/geometry';
import type { Roughness, SceneElement, StrokeStyle } from '../core/types';
import { useState } from 'react';
import { Icon } from './icons';
import { useEditorState } from './useEditor';

const STROKES = ['#1e1e1e', '#e03131', '#2f9e44', '#1971c2', '#f08c00'];
const TEXT_COLORS = ['#1e1e1e', '#ffffff', '#e03131', '#1971c2', '#2f9e44'];
const FILLS = ['transparent', '#ffc9c9', '#b2f2bb', '#a5d8ff', '#ffec99'];
const WIDTHS = [
  { value: 1, label: 'Fino' },
  { value: 2, label: 'Médio' },
  { value: 4, label: 'Grosso' },
];
const STYLES: Array<{ value: Roughness; label: string }> = [
  { value: 0, label: 'Reto' },
  { value: 1, label: 'À mão' },
  { value: 2, label: 'Rabisco' },
];
const STROKE_STYLES: Array<{ value: StrokeStyle; label: string }> = [
  { value: 'solid', label: 'Sólido' },
  { value: 'dashed', label: 'Tracejado' },
  { value: 'dotted', label: 'Pontilhado' },
];
const FONT_CHOICES: Array<{ value: 'hand' | 'sans'; label: string }> = [
  { value: 'hand', label: 'Manuscrita' },
  { value: 'sans', label: 'Normal' },
];
const ARROW_HEADS: Array<{ value: 'end' | 'start' | 'both' | 'none'; label: string }> = [
  { value: 'end', label: 'Fim' },
  { value: 'start', label: 'Início' },
  { value: 'both', label: 'Ambas' },
  { value: 'none', label: 'Nenhuma' },
];
const ARROW_KINDS: Array<{ value: 'straight' | 'elbow' | 'curve'; label: string }> = [
  { value: 'straight', label: 'Reta' },
  { value: 'elbow', label: 'Em ângulo' },
  { value: 'curve', label: 'Curva' },
];
const arrowKindOf = (el: SceneElement): 'straight' | 'elbow' | 'curve' => (el.type === 'arrow' && el.elbow ? 'elbow' : isCurved(el) ? 'curve' : 'straight');
const FONTS = [
  { value: 20, label: 'P' },
  { value: 28, label: 'M' },
  { value: 36, label: 'G' },
  { value: 48, label: 'GG' },
];

function Swatches({ label, colors, value, onPick }: { label: string; colors: string[]; value: string; onPick: (c: string) => void }) {
  return (
    <fieldset>
      <legend>{label}</legend>
      <div className="row">
        {colors.map((c) => (
          <button
            key={c}
            type="button"
            className={value === c ? 'swatch active' : 'swatch'}
            style={{ background: c === 'transparent' ? 'repeating-conic-gradient(#ddd 0 25%, #fff 0 50%) 50% / 10px 10px' : c }}
            aria-label={`${label}: ${c === 'transparent' ? 'transparente' : c}`}
            aria-pressed={value === c}
            onClick={() => onPick(c)}
          />
        ))}
        <input type="color" className="swatch-picker" aria-label={`Outra cor de ${label}`} value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#ffffff'} onChange={(e) => onPick(e.target.value)} />
      </div>
    </fieldset>
  );
}

function Choice<T extends string | number>({ label, options, value, onPick }: { label: string; options: Array<{ value: T; label: string }>; value: T; onPick: (v: T) => void }) {
  return (
    <fieldset>
      <legend>{label}</legend>
      <div className="row">
        {options.map((o) => (
          <button key={o.value} type="button" className={value === o.value ? 'choice active' : 'choice'} aria-pressed={value === o.value} onClick={() => onPick(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

const ALIGN: Array<{ kind: Align; label: string; icon: 'alignLeft' | 'alignCenterX' | 'alignRight' | 'alignTop' | 'alignCenterY' | 'alignBottom' }> = [
  { kind: 'left', label: 'Alinhar à esquerda', icon: 'alignLeft' },
  { kind: 'centerX', label: 'Centralizar na horizontal', icon: 'alignCenterX' },
  { kind: 'right', label: 'Alinhar à direita', icon: 'alignRight' },
  { kind: 'top', label: 'Alinhar ao topo', icon: 'alignTop' },
  { kind: 'centerY', label: 'Centralizar na vertical', icon: 'alignCenterY' },
  { kind: 'bottom', label: 'Alinhar à base', icon: 'alignBottom' },
];

const DISTRIBUTE: Array<{ axis: Axis; label: string; icon: 'distributeH' | 'distributeV' }> = [
  { axis: 'horizontal', label: 'Distribuir na horizontal', icon: 'distributeH' },
  { axis: 'vertical', label: 'Distribuir na vertical', icon: 'distributeV' },
];

export function PropertiesPanel({ store }: { store: EditorStore }) {
  const state = useEditorState(store);
  // On a small screen the panel starts folded so it does not cover the board.
  const [open, setOpen] = useState(() => !(typeof window !== 'undefined' && window.matchMedia?.('(max-width: 640px)').matches));
  const selected = store.getSelected();
  const drawing = state.tool !== 'select' && state.tool !== 'hand' && state.tool !== 'eraser';
  if (selected.length === 0 && !drawing) return null;

  // With a selection the panel shows the first element's values; otherwise the defaults for new ones.
  const shown = selected[0] ?? state.style;
  const hasFont = selected.length === 0 ? state.tool === 'text' || state.tool === 'formula' : selected.some((e) => e.type === 'text' || e.type === 'formula');
  const fontSize = selected.length === 0 ? state.style.fontSize : ((selected.find((e) => 'fontSize' in e) as { fontSize: number } | undefined)?.fontSize ?? state.style.fontSize);
  const labelled = selected.some((e) => 'label' in e && !!e.label);
  const noFill = selected.length > 0 && selected.every((e) => ['line', 'arrow', 'freedraw', 'text', 'formula'].includes(e.type));
  const labelledSize = (selected.find((e) => 'label' in e && !!e.label) as { labelSize?: number } | undefined)?.labelSize ?? 20;
  const shownSize = hasFont ? fontSize : labelledSize;
  const noFillTool = selected.length === 0 && ['line', 'arrow', 'freedraw', 'text', 'formula'].includes(state.tool);

  return (
    <aside className={open ? 'panel' : 'panel collapsed'} aria-label="Propriedades">
      <button type="button" className="panel-toggle" aria-expanded={open} aria-label="Propriedades" onClick={() => setOpen((o) => !o)}>
        <span>Propriedades</span>
        <span aria-hidden="true">{open ? '▾' : '▴'}</span>
      </button>
      <Swatches label="Traço" colors={STROKES} value={shown.strokeColor} onPick={(c) => store.setStyle({ strokeColor: c })} />
      {labelled && <Swatches label="Cor do texto" colors={TEXT_COLORS} value={(selected.find((e) => 'label' in e && !!e.label) as { labelColor?: string; strokeColor: string }).labelColor ?? (selected.find((e) => 'label' in e && !!e.label) as { strokeColor: string }).strokeColor} onPick={(c) => store.setStyle({ labelColor: c })} />}
      {!noFill && !noFillTool && <Swatches label="Fundo" colors={FILLS} value={shown.backgroundColor} onPick={(c) => store.setStyle({ backgroundColor: c })} />}
      {selected.some((e) => e.type === 'arrow') && (
        <Choice
          label="Tipo de seta"
          options={ARROW_KINDS}
          value={arrowKindOf(selected.find((e) => e.type === 'arrow')!)}
          onPick={(kind) => store.setArrowKind(kind)}
        />
      )}
      {selected.some((e) => e.type === 'arrow') && (
        <Choice
          label="Formato da ponta"
          options={[
            { value: 'open', label: 'Aberta' },
            { value: 'filled', label: 'Cheia' },
          ]}
          value={(selected.find((e) => e.type === 'arrow') as { tip?: 'filled' }).tip ?? 'open'}
          onPick={(v) => store.setArrowTip(v)}
        />
      )}
      {selected.some((e) => e.type === 'arrow') && (
        <Choice label="Pontas" options={ARROW_HEADS} value={(selected.find((e) => e.type === 'arrow') as { heads?: 'end' | 'start' | 'both' | 'none' }).heads ?? 'end'} onPick={(v) => store.setArrowHeads(v)} />
      )}
      {selected.some((e) => (e.type === 'arrow' || e.type === 'line') && !!e.label) && (
        <fieldset>
          <legend>Posição do texto</legend>
          <input
            type="range"
            min={10}
            max={90}
            step={5}
            aria-label="Posição do texto"
            value={Math.round(((selected.find((e) => (e.type === 'arrow' || e.type === 'line') && !!e.label) as { labelAt?: number }).labelAt ?? 0.5) * 100)}
            onChange={(e) => store.setLabelAt(Number(e.target.value) / 100)}
          />
        </fieldset>
      )}
      {selected.some((e) => e.type === 'rectangle') && (
        <Choice
          label="Cantos"
          options={[
            { value: 'square', label: 'Retos' },
            { value: 'round', label: 'Arredondados' },
          ]}
          value={((selected.find((e) => e.type === 'rectangle') as { radius?: number }).radius ?? 0) > 0 ? 'round' : 'square'}
          onPick={(v) => store.setCornerRadius(v === 'round')}
        />
      )}
      {!hasFont && <Choice label="Espessura" options={WIDTHS} value={shown.strokeWidth} onPick={(v) => store.setStyle({ strokeWidth: v })} />}
      {!hasFont && state.tool !== 'freedraw' && <Choice label="Estilo" options={STYLES} value={shown.roughness} onPick={(v) => store.setStyle({ roughness: v })} />}
      {!hasFont && state.tool !== 'freedraw' && <Choice label="Tipo de traço" options={STROKE_STYLES} value={(shown as { strokeStyle?: StrokeStyle }).strokeStyle ?? 'solid'} onPick={(v) => store.setStyle({ strokeStyle: v })} />}
      {(hasFont || labelled) && <Choice label="Tamanho" options={FONTS} value={FONTS.reduce((a, b) => (Math.abs(b.value - shownSize) < Math.abs(a.value - shownSize) ? b : a)).value} onPick={(v) => store.setStyle({ fontSize: v })} />}
      {(hasFont || labelled) && <Choice label="Fonte" options={FONT_CHOICES} value={(selected.find((e) => 'font' in e) as { font?: 'sans' } | undefined)?.font ?? (selected.length === 0 ? state.style.font : 'hand')} onPick={(v) => store.setStyle({ font: v })} />}
      <fieldset>
        <legend>Opacidade</legend>
        <input type="range" min={10} max={100} step={10} value={shown.opacity} aria-label="Opacidade" onChange={(e) => store.setStyle({ opacity: Number(e.target.value) })} />
      </fieldset>
      {selected.length > 1 && (
        <fieldset>
          <legend>Alinhar e distribuir</legend>
          <div className="row">
            {ALIGN.map((a) => (
              <button key={a.kind} type="button" className="icon-btn" aria-label={a.label} title={a.label} onClick={() => store.alignSelected(a.kind)}>
                <Icon name={a.icon} size={18} />
              </button>
            ))}
            {DISTRIBUTE.map((d) => (
              <button key={d.axis} type="button" className="icon-btn" aria-label={d.label} title={selected.length < 3 ? `${d.label} (precisa de 3 ou mais)` : d.label} disabled={selected.length < 3} onClick={() => store.distributeSelected(d.axis)}>
                <Icon name={d.icon} size={18} />
              </button>
            ))}
          </div>
        </fieldset>
      )}
      {selected.length > 0 && (
        <fieldset>
          <legend>Ações</legend>
          <div className="actions-list">
            {[
              { label: 'Trazer para frente', keys: ']', icon: 'front' as const, run: () => store.reorder('front') },
              { label: 'Enviar para trás', keys: '[', icon: 'back' as const, run: () => store.reorder('back') },
              { label: 'Girar 90°', keys: 'Alt+R', icon: 'rotate' as const, run: () => store.rotateSelected(Math.PI / 2) },
              { label: 'Duplicar', keys: 'Ctrl+D', icon: 'copy' as const, run: () => store.duplicateSelected() },
              { label: 'Apagar', keys: 'Delete', icon: 'trash' as const, run: () => store.deleteSelected() },
            ].map((a) => (
              <button key={a.label} type="button" className="action-row" aria-label={a.label} onClick={a.run}>
                <Icon name={a.icon} size={16} />
                <span>{a.label}</span>
                <kbd>{a.keys}</kbd>
              </button>
            ))}
          </div>
        </fieldset>
      )}
    </aside>
  );
}
