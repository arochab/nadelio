'use strict';

// Two interleaved prints on the opposite faces of triangular ridges.
// At either viewing angle one set of faces projects to almost zero width.
window.createLenticularPrint = function createLenticularPrint(canvas, onChoose) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return { update() {} };
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const panel = canvas.parentElement;
  const maxAngle = .745;
  const strips = 30;
  let angle = maxAngle, destination = maxAngle, frame = 0, lastTime = 0;
  let dataKey = '', textures = [], active = 0, drag = null;

  function makeTexture(value, side, brand, question) {
    const source = document.createElement('canvas');
    source.width = 1280; source.height = 760;
    const pen = source.getContext('2d');
    const paper = side ? '#bce6e3' : '#ff592e';
    const ink = side ? '#152c2c' : '#231c17';
    pen.fillStyle = paper; pen.fillRect(0,0,1280,760);
    // Engrave the plate in the texture itself. The ink remains on its facet
    // when the print turns, so there is no crossfade between the two images.
    pen.save(); pen.beginPath();pen.rect(0,84,1280,590);pen.clip();
    pen.strokeStyle=ink;
    const cx=side ? 1040 : 268, cy=side ? 204 : 550;
    for(let line=0;line<94;line++){
      const radius=14+line*9.3;
      pen.beginPath();
      for(let j=0;j<=260;j++){
        const theta=j*Math.PI/130;
        const bend=1+.24*Math.cos(3*theta+.47+line*.014)+.09*Math.sin(2*theta-.7);
        const x=cx+Math.cos(theta)*radius*bend*1.35;
        const y=cy+Math.sin(theta)*radius*bend*.9-.24*(x-cx);
        if(!j)pen.moveTo(x,y);else pen.lineTo(x,y);
      }
      pen.closePath();pen.lineWidth=2.1+1.9*Math.sin(line*.038)**2;pen.stroke();
    }
    pen.restore();pen.fillStyle = ink; pen.font = '600 46px Archivo, sans-serif';
    pen.fillText(brand,38,61);
    pen.textAlign = 'right'; pen.fillText(side ? 'Claude' : 'Google',1242,61);
    pen.fillRect(0,81,1280,3); pen.fillRect(0,674,1280,4);
    const typeSize = String(value).length > 1 ? 700 : 800;
    pen.font = typeSize+'px ArchivoBlack, sans-serif';
    const metrics = pen.measureText(value);
    const height = metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent;
    pen.textAlign = 'center';
    const center=side ? 515 : 766, baseline=383+height/2-metrics.actualBoundingBoxDescent;
    pen.lineJoin='round';pen.strokeStyle=ink;pen.lineWidth=15;
    pen.strokeText(value,center,baseline,1120);
    pen.fillStyle=side ? '#eafbf8' : '#fff3d4';
    pen.fillText(value,center,baseline,1120);
    pen.fillStyle=ink;pen.font = '600 39px Archivo, sans-serif'; pen.textAlign = 'left';
    pen.fillText(question,38,734,1060);
    pen.textAlign = 'right'; pen.fillText('#'+value,1242,734);
    return source;
  }
  function draw() {
    if (!textures.length) return;
    const w=canvas.clientWidth, h=canvas.clientHeight;
    if (!w || !h) return;
    const dpr=Math.min(devicePixelRatio || 1,2);
    if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
      canvas.width=Math.round(w*dpr); canvas.height=Math.round(h*dpr);
    }
    ctx.setTransform(dpr,0,0,dpr,0,0); ctx.clearRect(0,0,w,h);
    const width=2.38, pitch=width/strips, relief=pitch*.52;
    const ca=Math.cos(angle), sa=Math.sin(angle);
    const tilt=.18, roll=-.125;
    const camera=(x,y,z)=>{
      const horizontal=x*ca+z*sa;
      const depth=-x*sa+z*ca;
      const vertical=y*Math.cos(tilt)-depth*Math.sin(tilt);
      const perspective=1/(1-depth*.16);
      return [perspective*(horizontal*Math.cos(roll)-vertical*Math.sin(roll)),
              perspective*(horizontal*Math.sin(roll)+vertical*Math.cos(roll))];
    };
    const bounds=[];
    for (const x of [-width/2,width/2]) for (const y of [-.5,.5]) {
      bounds.push(camera(x,y,-.115),camera(x,y,relief));
    }
    const xs=bounds.map(p=>p[0]),ys=bounds.map(p=>p[1]);
    const xmin=Math.min(...xs),xmax=Math.max(...xs),ymin=Math.min(...ys),ymax=Math.max(...ys);
    const scale=Math.min(w*.94/(xmax-xmin),h*.90/(ymax-ymin));
    const project=(x,y,z)=>{
      const [u,v]=camera(x,y,z);
      return [w*.5+scale*(u-(xmin+xmax)/2),h*.48+scale*(v-(ymin+ymax)/2)];
    };
    function polygon(points,fill,stroke){
      ctx.beginPath(); points.forEach(([x,y],i)=>i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
      ctx.closePath(); ctx.fillStyle=fill;ctx.fill();
      if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=.85;ctx.stroke();}
    }
    const l=-width/2,r=width/2,top=-.50,bottom=.50;
    // The backing and its exposed edges keep the object legible while it turns.
    const corners=z=>[project(l,top,z),project(r,top,z),project(r,bottom,z),project(l,bottom,z)];
    const front=corners(0),back=corners(-.115);
    ctx.save();ctx.shadowColor='rgba(0,0,0,.70)';ctx.shadowBlur=22;ctx.shadowOffsetY=13;
    polygon(back,'#191a18');ctx.restore();
    for(let i=0;i<4;i++){const j=(i+1)%4;polygon([back[i],back[j],front[j],front[i]],['#a7a59a','#595a53','#6f7067','#adafa5'][i],'#2d302a');}
    polygon(front,'#251f1b');
    for(let k=0;k<strips;k++) {
      const i=angle>=0 ? strips-1-k : k;
      const x=l+i*pitch;
      for(let side=0;side<2;side++){
        const startX=x+(side ? pitch/2 : 0), endX=startX+pitch/2;
        const z0=side ? relief : 0, z1=side ? 0 : relief;
        const a=project(startX,top,z0),b=project(endX,top,z1),d=project(startX,bottom,z0);
        const bx=b[0]-a[0],by=b[1]-a[1],dx=d[0]-a[0],dy=d[1]-a[1];
        const area=bx*dy-by*dx;
        if(area<=.25)continue;
        const source=textures[side];
        ctx.save();ctx.transform(bx,by,dx,dy,a[0],a[1]);
        ctx.drawImage(source,i*source.width/strips,0,source.width/strips,source.height,0,0,1.012,1);
        ctx.fillStyle='rgba(13,16,14,'+(side===active ? .03 : .19)+')';ctx.fillRect(0,0,1,1);
        ctx.restore();
        ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(d[0],d[1]);
        ctx.strokeStyle=side ? 'rgba(255,244,218,.50)' : 'rgba(20,18,14,.32)';
        ctx.lineWidth=Math.max(.6,w/1160);ctx.stroke();
      }
    }
  }
  function advance(time) {
    const dt=Math.min(48,time-(lastTime||time-16));
    lastTime=time;
    angle += (destination-angle)*(1-Math.exp(-dt/76));
    if(Math.abs(destination-angle)<.001 || motion.matches){angle=destination;frame=0;lastTime=0;draw();return;}
    draw();frame=requestAnimationFrame(advance);
  }
  function turn(view){
    destination=view ? -maxAngle : maxAngle;
    cancelAnimationFrame(frame);frame=0;lastTime=0;
    if(motion.matches || Math.abs(angle-destination)<.001){angle=destination;draw();}
    else frame=requestAnimationFrame(advance);
  }
  panel.addEventListener('pointerdown',event=>{
    if(!textures.length || event.button!==0 || !event.isPrimary)return;
    drag={id:event.pointerId,x:event.clientX,y:event.clientY,angle,moved:false};
    cancelAnimationFrame(frame);frame=0;
  });
  panel.addEventListener('pointermove',event=>{
    if(!drag||event.pointerId!==drag.id)return;
    const delta=event.clientX-drag.x, vertical=event.clientY-drag.y;
    if(!drag.moved && Math.abs(vertical)>8 && Math.abs(vertical)>Math.abs(delta)){drag=null;turn(active);return;}
    if(!drag.moved && Math.abs(delta)<5)return;
    if(!drag.moved){drag.moved=true;panel.setPointerCapture(event.pointerId);}
    if(!motion.matches){angle=Math.min(maxAngle,Math.max(-maxAngle,drag.angle+delta/(panel.clientWidth*.44)*2*maxAngle));draw();}
  });
  function release(event){
    if(!drag||drag.id!==event.pointerId)return;
    const delta=event.clientX-drag.x;
    const view=event.type==='pointercancel' ? active : !drag.moved ? 1-active : Math.abs(delta)<12 ? active : delta<0 ? 1 : 0;
    drag=null;
    if(panel.hasPointerCapture(event.pointerId))panel.releasePointerCapture(event.pointerId);
    onChoose(view);
  }
  panel.addEventListener('pointerup',release);panel.addEventListener('pointercancel',release);
  panel.addEventListener('pointerleave',()=>{if(drag && !drag.moved){drag=null;turn(active);}});
  new ResizeObserver(draw).observe(panel);
  motion.addEventListener('change',()=>turn(active));
  let lastLabels, lastBrand, lastQuestion;
  function refresh(){if(!lastLabels)return;textures=lastLabels.map((n,i)=>makeTexture(n,i,lastBrand,lastQuestion));draw();}
  document.fonts.load('48px ArchivoBlack').then(refresh).catch(()=>{});
  return {texture(view){return textures[view];},update(labels,view,brand,question){
    active=view;
    const key=JSON.stringify([labels,brand,question]);
    if(key!==dataKey){dataKey=key;lastLabels=labels;lastBrand=brand;lastQuestion=question;refresh();}
    canvas.classList.add('painted');turn(view);
  }};
};
