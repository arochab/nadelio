'use strict';

// The columns list only the entries present in the bundled example.
function renderRankProof(sample, translate) {
  const selector = document.getElementById('proof-query');
  const graph = document.getElementById('proof-graph');
  const googleList = document.getElementById('proof-google');
  const aiList = document.getElementById('proof-ai');
  const paper = document.getElementById('proof-weave');
  const context = paper.getContext('2d');
  let strands = [];
  if (!sample.queries.length) return;

  function typeset(list, records) {
    list.replaceChildren(...records.map(entry => {
      const row = document.createElement('li');
      const place = document.createElement('span');
      row.value = entry.rank;
      row.classList.toggle('focused', entry.name === sample.brand);
      place.className = 'place';
      place.setAttribute('aria-hidden', 'true');
      place.textContent = entry.rank;
      row.append(place, document.createTextNode(entry.name));
      return row;
    }));
  }

  function draw() {
    if (!context || !paper.clientWidth || !paper.clientHeight) return;
    const width = paper.clientWidth, height = paper.clientHeight;
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    paper.width = Math.round(width * scale);
    paper.height = Math.round(height * scale);
    context.scale(scale, scale);
    const top = paper.getBoundingClientRect().top;
    for (const strand of strands) {
      const left = googleList.children[strand.left].getBoundingClientRect();
      const right = aiList.children[strand.right].getBoundingClientRect();
      const y1 = left.top - top + left.height / 2;
      const y2 = right.top - top + right.height / 2;
      const lines = strand.focused ? 7 : 1;
      context.strokeStyle = strand.focused ? '#ff7950' : '#838b7d';
      context.lineWidth = strand.focused ? 1.8 : 1;
      for (let i = 0; i < lines; i++) {
        const offset = (i - (lines - 1) / 2) * 2.8;
        context.beginPath();
        context.moveTo(0, y1 + offset);
        context.bezierCurveTo(width * .36, y1 + offset, width * .64, y2 + offset, width, y2 + offset);
        context.stroke();
      }
    }
  }

  function show() {
    const index = selector.selectedIndex;
    const query = sample.queries[index];
    const column = key => sample.ranking.flatMap(row => {
      const rank = row[key]?.[query]?.rank;
      return Number.isInteger(rank) && rank > 0 ? [{name: row.brand, rank}] : [];
    }).sort((a, b) => a.rank - b.rank);
    const google = column('cells'), ai = column('ai_cells');
    const leader = sample.serp_landscape?.queries?.[query]?.find(entry => entry.rank === 1);
    if (leader && !google.some(entry => entry.rank === 1)) google.unshift({name: leader.host, rank: 1});
    typeset(googleList, google);
    typeset(aiList, ai);
    strands = google.flatMap((entry, left) => {
      const right = ai.findIndex(other => other.name === entry.name);
      return right < 0 ? [] : [{left, right, focused: entry.name === sample.brand}];
    }).sort((a, b) => Number(a.focused) - Number(b.focused));
    const g = google.find(entry => entry.name === sample.brand);
    const a = ai.find(entry => entry.name === sample.brand);
    const reading = document.getElementById('proof-reading');
    if (g && a) {
      reading.textContent = translate(sample.brand + ' arrive ' + (g.rank === 1 ? 'en tête' : g.rank + 'e') + ' sur Google. Claude cite la marque ' + (a.rank === 1 ? 'en premier' : 'en position ' + a.rank) + '.',
        sample.brand + ' appears at #' + g.rank + ' on Google. Claude lists it at #' + a.rank + '.');
    } else reading.textContent = translate('L’exemple est incomplet pour cette recherche.', 'The example is incomplete for this search.');
    document.getElementById('try-example').href = '/exemple/?q=' + index;
    graph.hidden = false;
    draw();
  }
  selector.replaceChildren(...sample.queries.map(query => new Option(query)));
  selector.hidden = document.getElementById('proof-label').hidden = false;
  selector.addEventListener('change', show);
  show();
  if (window.ResizeObserver) new ResizeObserver(draw).observe(paper);
  else window.addEventListener('resize', draw);
  document.fonts.ready.then(draw);
}
