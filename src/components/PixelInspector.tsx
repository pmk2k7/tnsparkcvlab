import { rgbToHex } from '../lib/stage';

export type HoverInfo = {
  x: number;
  y: number;
  r: number;
  g: number;
  b: number;
  a: number;
  cx: number;
  cy: number;
};

export function PixelInspector({ hover }: { hover: HoverInfo | null }) {
  const hex = hover ? rgbToHex(hover.r, hover.g, hover.b) : '—';

  return (
    <section className="inspector">
      <h3>Pixel inspector</h3>
      <div className="inspector-body">
        <span
          className="swatch"
          style={{
            background: hover
              ? hex
              : 'repeating-conic-gradient(#E7E0D2 0% 25%, #FFFDF9 0% 50%) 50% / 10px 10px',
          }}
          aria-hidden="true"
        />
        <div className="inspector-values">
          <span className="hex">{hex}</span>
          <span className="rgb">
            {hover ? `R ${hover.r}   G ${hover.g}   B ${hover.b}` : 'Move over the picture'}
          </span>
          <span className="coords">{hover ? `x ${hover.x} · y ${hover.y}` : '\u00a0'}</span>
        </div>
      </div>
    </section>
  );
}
