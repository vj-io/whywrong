import { ImageResponse } from 'next/og';
import { SUMS } from '@/components/landing/example';
import { BRAND } from '@/content/brand';

export const alt = 'Four fraction sums on a slate board, all wrong by the same rule';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

// Image generation has no access to the CSS tokens: these repeat slate, wood, chalk and hand from globals.css.
export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', background: '#1f3a30', border: '24px solid #7d5232', color: '#f4f3ea', padding: 60 }}>
        <div style={{ display: 'flex', fontSize: 40 }}>{BRAND.name}</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', color: '#ffe08a', fontSize: 56 }}>
          {SUMS.map(([x, y, wrote]) => <div key={x + y} style={{ display: 'flex', width: '50%', padding: '14px 0' }}>{`${x} + ${y} = ${wrote}`}</div>)}
        </div>
        <div style={{ display: 'flex', fontSize: 36 }}>Same student. One rule. Can you see it?</div>
      </div>
    ),
    size,
  );
}
