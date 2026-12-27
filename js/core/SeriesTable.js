// The ending of a series race (view.table): the winner card, then the standings, then on
// the last day the champion. Presentation only, in seconds on the clock of the ending.
//
// table = { title, cta, rows: [{ id, points, gain, was }], champion: { id, title, line } | null }
// Rows come in their new order; `was` is the earlier place (0 = first), null before the first race.
export const SERIES = {
  card: 1.5, table: 3.4, champion: 2.8, // how long each part stays
  count: 0.6, counted: 1.1,             // the points of this race arrive
  move: 1.3, moved: 1.8,                // then the rows change places
  crown: 0.35,                          // the crown lands on the champion
};

const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const smooth = (k) => k * k * (3 - 2 * k);

// Seconds the table and its champion add after the winner card.
export const seriesLength = (table) => SERIES.table + (table.champion ? SERIES.champion : 0);

// The rows t seconds into the table. `place` is fractional while a row travels.
export function tableAt(table, t) {
  const counted = clamp01((t - SERIES.count) / (SERIES.counted - SERIES.count));
  const travelled = smooth(clamp01((t - SERIES.move) / (SERIES.moved - SERIES.move)));
  return table.rows.map((r, i) => {
    const was = r.was ?? i;
    return {
      id: r.id, points: r.points - r.gain + Math.round(r.gain * counted), gain: t >= SERIES.count ? r.gain : 0,
      place: was + (i - was) * travelled, up: was - i, settled: t >= SERIES.moved,
    };
  });
}

// Bus events of the table, in seconds from its start, for the sound.
export function seriesCues(table) {
  const cues = [[SERIES.count, 'table:points']];
  if (table.rows.some((r, i) => (r.was ?? i) !== i)) cues.push([SERIES.move, 'table:order']);
  if (table.champion) cues.push([SERIES.table + SERIES.crown, 'table:crown']);
  return cues;
}
