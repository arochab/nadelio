'use strict';

// Print the typed name as a stack of die-cut sheets. The native input owns the text.
(() => {
  const plate = document.querySelector('.type-field');
  const paper = document.getElementById('imprint');
  const field = document.getElementById('brand');
  const fallback = plate.querySelector('.type-fallback');
  function displayName() {
    const characters = Array.from(field.value.trim() || '?');
    return characters.length > 22 ? characters.slice(0, 21).join('') + '…' : characters.join('');
  }
  function syncText() { fallback.textContent = displayName(); }
  syncText();
  field.addEventListener('input', syncText);
  const ctx = paper.getContext('2d');
  if (!ctx) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const mask = document.createElement('canvas');
  const face = document.createElement('canvas');
  const side = document.createElement('canvas');
  const edge = document.createElement('canvas');
  const cut = mask.getContext('2d');
  const front = face.getContext('2d');
  const ink = '#171715', stock = '#f6f3e8';
  let inputFrame;

  function tint(canvas, color) {
    canvas.width = face.width; canvas.height = face.height;
    const c = canvas.getContext('2d');
    c.drawImage(face,0,0);
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = color; c.fillRect(0,0,canvas.width,canvas.height);
  }

  function compose() {
    inputFrame = 0;
    const w = Math.round(plate.clientWidth), h = Math.round(plate.clientHeight);
    if (!w || !h) return;
    const name = displayName();
    const ratio = Math.min(devicePixelRatio || 1, 1.65, 2000/w);
    paper.width = Math.round(w*ratio); paper.height = Math.round(h*ratio);
    // Each strip follows the curved baseline; counterforms stay cut through every sheet.
    const width = Array.from(name).length === 1 ? Math.min(w * .68, h * .53) : w * .90;
    const gw = Math.max(12,Math.round(width*ratio));
    const heightToWidth = Array.from(name).length > 10 ? .30 : .48;
    const gh = Math.max(12, Math.round(Math.min(h * .60, w * heightToWidth) * ratio));
    mask.width=gw; mask.height=gh;
    cut.font='180px ArchivoBlack, sans-serif';
    const m=cut.measureText(name), left=m.actualBoundingBoxLeft, right=m.actualBoundingBoxRight;
    const ascent=m.actualBoundingBoxAscent || 140, descent=m.actualBoundingBoxDescent || 2;
    const sx=(gw-4)/Math.max(left+right,1), sy=(gh-4)/(ascent+descent);
    cut.setTransform(sx,0,0,sy,2+left*sx,2+ascent*sy);
    cut.fillStyle=ink; cut.fillText(name,0,0);
    face.width=gw; face.height=Math.max(gh+8,Math.round(gh*1.52));
    const baseline=face.height-gh;
    const step=Math.max(1,Math.round(gw/680));
    for (let x=0;x<gw;x+=step) {
      const t=x/gw;
      const bend=.48+.31*Math.cos(t*Math.PI*2+.38)-.28*Math.sin(t*Math.PI);
      const lift=.86+.13*Math.cos((t-.18)*Math.PI*2);
      const sw=Math.min(step,gw-x);
      front.drawImage(mask,x,0,sw,gh,x,baseline*bend+(1-lift)*gh*.65,sw,gh*lift);
    }
    tint(side,ink); tint(edge,stock);
    const depth=Math.max(4,Math.min(h*.18,w*.095)*ratio);
    paint(paper.width, paper.height, depth);
    plate.classList.add('painted');
  }

  function paint(w, h, depth) {
    ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,w,h);
    const dx=depth*.72, dy=depth*.83;
    const x=(w-face.width-dx)*.5, y=(h-face.height-dy)*.52+depth*.10;
    const layers=Math.min(75,Math.max(14,Math.ceil(depth/1.5)));
    for(let i=layers;i>0;i--) {
      const f=i/layers;
      const sheet=i%5===0 ? edge:side;
      ctx.drawImage(sheet,Math.round(x+dx*f),Math.round(y+dy*f));
    }
    ctx.drawImage(side,x-1,y+1);
    ctx.drawImage(edge,x,y);
  }

  function redraw() {
    if (!inputFrame) inputFrame=requestAnimationFrame(compose);
  }
  plate.addEventListener('pointermove', e=>{
    if (e.pointerType!=='mouse' || reduced.matches) return;
    const box=plate.getBoundingClientRect();
    const position = Math.max(-1, Math.min(1, 2 * (e.clientX - box.left) / box.width - 1));
    paper.style.transform = 'perspective(1400px) rotateY(' + (position * 2.4) + 'deg)';
  });
  const reset = () => { paper.style.transform = ''; };
  plate.addEventListener('pointerleave', reset);
  reduced.addEventListener('change', reset);
  field.addEventListener('input',redraw);
  new ResizeObserver(redraw).observe(plate);
  document.fonts.load('180px ArchivoBlack').then(redraw);
  redraw();
})();
