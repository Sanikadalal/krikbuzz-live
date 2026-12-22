// [name, shield colour, glyph colour, filled glyph, stroked glyph]
const TEAMS: Record<string, [string, string, string, string, string]> = {
  KOC: ['Kochi Tides', '#0E6E8C', '#E8F8FD', 'M22 9 a4 4 0 1 1 0 8 a4 4 0 1 1 0 -8 Z', 'M9 24 q4.3 -5 8.6 0 t8.6 0 t8.6 0 M12 31 q3.3 -4 6.6 0 t6.6 0 t6.6 0'],
  NAG: ['Nagpur Comets', '#C9452B', '#FFF1EC', 'M28 11 a6 6 0 1 1 0 12 a6 6 0 1 1 0 -12 Z', 'M20 21 L11 30 M23 25 L16 33 M18 15 L9 22'],
};

export default function Crest({ team, size = 44 }: { team: string; size?: number }) {
  const t = TEAMS[team] ?? TEAMS.KOC!;
  return (
    <svg width={size} height={size} viewBox="0 0 44 44" role="img" aria-label={`${t[0]} crest`} style={{ display: 'block', flex: 'none' }}>
      <path d="M22 1 C30 5 36 5 42 5 C43 24 37 37 22 43 C7 37 1 24 2 5 C8 5 14 5 22 1 Z" fill={t[1]} />
      <path d={t[3]} fill={t[2]} />
      <path d={t[4]} fill="none" stroke={t[2]} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
