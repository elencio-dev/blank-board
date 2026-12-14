import type { ImportSession } from '../core/importSession';
import type { ReferenceStore } from '../core/reference';
import { ElementView } from '../render/ElementView';
import { useImportState, useObjectUrl, useReferenceState } from './useImport';

/** The reference picture, drawn under everything else. It cannot be clicked or moved by accident. */
export function ReferenceLayer({ reference }: { reference: ReferenceStore }) {
  const image = useReferenceState(reference);
  const url = useObjectUrl(image?.blob ?? null);
  if (!image || !image.visible || !url) return null;
  return <image data-testid="reference-image" href={url} x={image.x} y={image.y} width={image.width} height={image.height} opacity={image.opacity} preserveAspectRatio="none" pointerEvents="none" />;
}

/** What is waiting for review, drawn faintly over the board, and the spot on the picture it came from. */
export function SuggestionGhosts({ session, zoom }: { session: ImportSession; zoom: number }) {
  const state = useImportState(session);
  if (state.phase !== 'review') return null;
  const pending = session.pending();
  const highlighted = state.suggestions.find((s) => s.id === state.highlighted && !state.status[s.id]);
  return (
    <g pointerEvents="none">
      <g data-testid="import-ghosts" className="ghosts" transform={`translate(${state.offset} 0)`}>
        {pending.map((s) => (
          <ElementView key={s.id} el={s.element} />
        ))}
      </g>
      {highlighted && (
        <rect
          data-testid="import-highlight"
          className="import-highlight"
          x={highlighted.source.x - 4}
          y={highlighted.source.y - 4}
          width={highlighted.source.width + 8}
          height={highlighted.source.height + 8}
          strokeWidth={2 / zoom}
          rx={4}
        />
      )}
    </g>
  );
}
