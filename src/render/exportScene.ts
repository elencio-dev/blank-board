import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { unionBounds } from '../core/geometry';
import { getAABB } from '../core/rotation';
import type { SceneElement } from '../core/types';
import { ElementView } from './ElementView';

export interface ExportOptions {
  /** Paint a white background (otherwise transparent). */
  background: boolean;
  padding: number;
}

export interface ExportedSvg {
  svg: string;
  width: number;
  height: number;
}

/** The whole board (or the given elements) as a standalone SVG string. */
export function sceneToSvg(elements: readonly SceneElement[], options: ExportOptions = { background: true, padding: 24 }): ExportedSvg {
  const box = elements.length ? unionBounds(elements.map(getAABB)) : { x: 0, y: 0, width: 100, height: 100 };
  const pad = options.padding;
  const x = box.x - pad;
  const y = box.y - pad;
  const width = Math.ceil(box.width + pad * 2);
  const height = Math.ceil(box.height + pad * 2);
  const children = [
    ...(options.background ? [h('rect', { key: 'bg', x, y, width, height, fill: '#ffffff' })] : []),
    ...elements.map((el) => h(ElementView, { key: el.id, el })),
  ];
  const svg = renderToStaticMarkup(
    h('svg', { xmlns: 'http://www.w3.org/2000/svg', width, height, viewBox: `${x} ${y} ${width} ${height}` }, children),
  );
  return { svg, width, height };
}

export function svgToPngBlob({ svg, width, height }: ExportedSvg, scale = 2): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = width * scale;
      canvas.height = height * scale;
      const c = canvas.getContext('2d');
      if (!c) return reject(new Error('Canvas indisponível.'));
      c.scale(scale, scale);
      c.drawImage(image, 0, 0, width, height);
      URL.revokeObjectURL(url);
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Não foi possível gerar o PNG.'))), 'image/png');
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Não foi possível gerar a imagem.'));
    };
    image.src = url;
  });
}

export function download(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
