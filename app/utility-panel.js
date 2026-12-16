// Keep the plan aligned to the entrance, even on the opposite side of
// Utilities Way. A small key locates this visit within the full district.
function inspectUtility(f) {
  const site = lookupWorld.utilityDistrict(f.yard.centre);
  if (!site || site.id !== f.yard.id) return;
  const plot = site.plots.find(a => a.code === f.yard.code);
  const focus = plot || site;
  const { canvas, ctx, at } = facilityPlan(plot ? plot.lot.p : site.claim.p, focus.c, focus.u, focus.v, '#f8f5ed');
  const a = at(focus.c),
    b = at(add(focus.c, focus.u, 1));
  const scale = dist(a, b);
  let facts = [
    ['Facilities', site.plots.length],
    ['Junction', site.roadName],
    ['Access', 'Utilities Way']
  ];
  $('picked').textContent = f.tags.name || plot?.name || 'Utilities Way';
  $('kind').textContent = plot ? plot.description : 'Service road and distribution network';
  canvas.setAttribute(
    'aria-label',
    plot ? plot.name + ' site plan with the entrance at the bottom' : 'The ten facilities on Utilities Way'
  );
  if (plot) {
    facts = [...plot.facts, ['Road', site.roadName]];
    const left = p => add(at(p), [-1, 0], 145);
    drawUtilityYards(ctx, plot.parts, left, scale, true);
    if (f.yard.type !== 'lot' && f.yard.type !== 'road') {
      const [x, y] = left(f.yard.centre);
      ctx.beginPath();
      ctx.arc(x, y, 9, 0, Math.PI * 2);
      ctx.lineWidth = 6;
      ctx.strokeStyle = 'white';
      ctx.stroke();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#c34423';
      ctx.stroke();
    }
    const title = (text, x, y, size) => {
      ctx.fillStyle = '#244b48';
      ctx.textAlign = 'center';
      ctx.font = '600 ' + size + 'px "Noto Sans", sans-serif';
      ctx.fillText(text, x, y, 266);
    };
    title('Entrance', 155, 289, 19);
    title('Utilities Way', 435, 64, 25);
    for (const other of site.plots) {
      const p = sub(other.c, site.c),
        x = 435 + (51 * dot(p, site.u)) / 150,
        y = 153 + (31 * dot(p, site.v)) / 90;
      ctx.fillStyle = plot === other ? '#ad4427' : '#aec6bc';
      ctx.fillRect(x - 23, y - 24, 46, 48);
    }
    title(plot.name, 435, 248, 20);
    title('Dashed lines run underground', 435, 280, 17);
  } else drawUtilityYards(ctx, site.parts, at, scale, true);
  facilityLinks(f, 'yard', 'Visit Utilities Way', facts);
}
