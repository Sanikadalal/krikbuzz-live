// One component draws every delivery: the over strip, the feed, replay, chat markers and Ask evidence.
const ball = (a: string, b: string, c: string) => `radial-gradient(circle at 34% 24%, ${a} 0%, ${b} 46%, ${c} 100%)`;
const gloss = (g: string) => `inset 0 1px 1px rgba(255,255,255,0.65), inset 0 -3px 6px rgba(0,0,0,0.28), 0 4px 10px ${g}`;

// [background, ink, seam, glow, label]
const LOOKS: Record<string, [string, string, string, string, string]> = {
  '0': [ball('#5E6EA8', '#34427A', '#202B5C'), '#FFFFFF', 'rgba(255,255,255,0.40)', 'rgba(3,8,40,0.35)', 'Dot ball'],
  '4': [ball('#7FA6FF', '#2F62FF', '#1238C9'), '#FFFFFF', 'rgba(255,255,255,0.75)', 'rgba(47,98,255,0.50)', 'Four'],
  '6': [ball('#FFE0A3', '#FF9A2B', '#F0670A'), '#1F0C00', 'rgba(255,255,255,0.95)', 'rgba(255,122,26,0.55)', 'Six'],
  W: [ball('#FF7466', '#CF1420', '#7D0610'), '#FFFFFF', 'rgba(255,255,255,0.85)', 'rgba(220,20,40,0.50)', 'Wicket'],
  wd: [ball('#FFFFFF', '#D7DFF7', '#A9B6DE'), '#0B1548', 'rgba(11,21,72,0.35)', 'rgba(3,8,40,0.30)', 'Wide'],
  nb: [ball('#FFFFFF', '#D7DFF7', '#A9B6DE'), '#0B1548', 'rgba(11,21,72,0.35)', 'rgba(3,8,40,0.30)', 'No ball'],
};

export default function Ball({ v, size = 44 }: { v: string; size?: number }) {
  const next = v === 'next';
  const run = [ball('#FFFFFF', '#E9EEFC', '#B6C2E8'), '#0B1548', 'rgba(11,21,72,0.40)', 'rgba(3,8,40,0.30)', `${v} ${v === '1' ? 'run' : 'runs'}`] as const;
  const l = LOOKS[v] ?? run;
  return (
    <div
      role="img"
      aria-label={next ? 'Still to be bowled' : l[4]}
      style={{
        width: size, height: size, flex: 'none', boxSizing: 'border-box', position: 'relative', borderRadius: '50%',
        background: next ? 'rgba(120,138,200,0.14)' : l[0],
        border: next ? '1.5px dashed rgba(120,138,200,0.75)' : '0 solid transparent',
        boxShadow: next ? 'none' : gloss(l[3]), color: l[1],
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontFamily: 'var(--font-sora), Arial, sans-serif', fontWeight: 700, lineHeight: 1,
        fontSize: Math.round(size * (v.length > 1 ? 0.32 : 0.44)),
      }}
    >
      <svg width="100%" height="100%" viewBox="0 0 40 40" aria-hidden="true" style={{ position: 'absolute', left: 0, top: 0, display: 'block' }}>
        <path d="M12 4 C6 13 6 27 12 36 M8.500 6.500 C3.500 14 3.500 26 8.500 33.500" fill="none" stroke={next ? 'transparent' : l[2]} strokeWidth="1.5" strokeDasharray="1.6 2.2" strokeLinecap="round" />
      </svg>
      <span style={{ position: 'relative', left: '6%' }}>{next ? '' : v}</span>
    </div>
  );
}
