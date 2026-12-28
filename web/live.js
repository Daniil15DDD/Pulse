'use strict';
/* Living pictures: the still image is drawn through a small WebGL program that moves the water, the light or the lines.
   Without WebGL, or with reduced motion, the plain picture stays. It rests whenever it is off screen. */
const LIVE = {week: [1, .9, 'week'], heart: [3, 1], trends: [4, 1], month: [4, 1.2], ranges: [5, 1], body: [6, 1.5], 'body-mid': [6, 1], 'body-low': [6, .6], history: [7, 1]};
// Water gets rougher and lights get slower as the score drops
[2.2, 1.5, 1.1, .85, .65].forEach((p, i) => { const n = i + 1, soft = [.4, .6, .8, 1, 1.2][i]; for (const k of ['ready', 'sleep']) LIVE[`${k}-${n}a`] = [1, p, `${k}-${n}a`]; LIVE[`ready-${n}b`] = [4, soft]; LIVE[`sleep-${n}b`] = [8, soft * .5]; LIVE[`active-${n}a`] = [2, soft]; LIVE[`active-${n}b`] = [4, soft * .7]; });
[['good', .7, 1], ['ok', 1, .8], ['low', 1.9, 1.3]].forEach(([m, p, q]) => { LIVE[`home-morning-${m}`] = [1, p, `home-morning-${m}`]; LIVE[`home-day-${m}`] = [6, q]; LIVE[`home-evening-${m}`] = [9, q]; LIVE[`home-night-${m}`] = [m === 'low' ? 9 : 10, q]; });
const liveCode = `precision highp float;varying vec2 p;uniform sampler2D pic,mask;uniform float t,kind,power,beat;
float h(vec2 q){return fract(sin(dot(q,vec2(12.99,78.23)))*43758.5);}
float n(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
void main(){vec2 u=p,d=vec2(0);float g=1.;
 if(kind<1.5){float w=max(0.,p.y-.549)/.451,free=1.-texture2D(mask,p).r,z=1./(w+.045);
  if(w>0.){float a=min(1.,w*7.)*free*power;d.x=a*(.0017+.0052*w)*(sin(z*5.5+t*1.5+n(vec2(p.x*5.,z*2.))*5.)+.55*sin(z*12.-t*2.1+p.x*17.));d.y=a*(.0008+.0075*w)*sin(z*4.+t*1.1+n(vec2(p.x*7.+t*.15,z*1.6-t*.35))*6.);g+=free*.5*min(1.,w*6.)*(n(vec2(p.x*24.+t*.25,z*3.4-t*.8))-.5);}
  else g+=free*.16*(n(vec2(p.x*3.-t*.05,p.y*9.+t*.03))-.5);}
 else if(kind<2.5){vec2 q=(p-vec2(.74,.46))*vec2(2.2,1.);float r=length(q),a=atan(q.y,q.x);g+=smoothstep(.05,.3,r)*power*1.9*(n(vec2(a*42.,r*3.2-t*.85))*n(vec2(a*13.+4.,r*1.7-t*.5))*2.-.46)+(1.-smoothstep(0.,.2,r))*.13*sin(t*1.3);}
 else if(kind<3.5){float b=fract(t*beat),lub=exp(-pow((b-.12)/.07,2.))+.55*exp(-pow((b-.36)/.08,2.)),s=fract(t*beat/3.)*1.5-.2;g=.76+.34*lub+1.15*exp(-pow((p.x-s)/.10,2.))*smoothstep(.02,.35,p.x);}
 else if(kind<4.5){d.y=power*(.0062*sin(p.x*8.+t*.55+p.y*11.)+.0036*sin(p.x*19.-t*.8+p.y*5.));d.x=.0022*sin(p.y*13.+t*.45);g+=.22*(n(vec2(p.x*4.-t*.22,p.y*5.))-.5);}
 else if(kind<5.5){vec2 q=(p-vec2(.72,.52))*vec2(2.2,1.);float r=length(q);g+=.46*sin(r*17.-t*1.25)*smoothstep(.05,.2,r)+.09*sin(t*1.1)*(1.-smoothstep(0.,.12,r));}
 else if(kind<6.5){float s=t*.16*power;d=.0085*vec2(n(p*vec2(5.5,2.5)+vec2(0.,s*3.))-.5,n(p*vec2(5.5,2.5)+vec2(9.,s*3.+4.))-.5)*2.+vec2(.0025*sin(t*.31*power),.005*sin(t*.43*power));g+=.2*(n(vec2(p.x*3.+t*.11,p.y*3.))-.5);}
 else if(kind>7.5&&kind<8.5){vec2 q=(p-vec2(.72,.40))*vec2(2.2,1.);float r=length(q),a=atan(q.y,q.x),up=smoothstep(.80,.70,p.y);g+=up*power*(1.3*smoothstep(.10,.30,r)*(n(vec2(cos(a)*4.+r*9.,sin(a)*4.+r*46.-t*.22))-.5)+.25*sin(t*.9)*(1.-smoothstep(0.,.12,r)));}
 else if(kind>8.5&&kind<9.5){float up=smoothstep(.52,.30,p.y);d.x=.010*power*up*(n(vec2(p.x*2.5-t*.05,p.y*7.))-.5);g+=power*.34*(n(vec2(p.x*2.6-t*.07,p.y*5.+t*.015))-.5)+.10*sin(t*.35)*(1.-smoothstep(0.,.35,length((p-vec2(.70,.42))*vec2(2.2,1.))));}
 else if(kind>9.5){float up=smoothstep(.66,.60,p.y),y=up>.5?p.y:1.32-p.y;d.x=power*(.010*(n(vec2(p.x*7.+t*.11,y*2.-t*.06))-.5)+(1.-up)*.004*sin(p.y*120.+t*1.4));g+=power*(.75*(n(vec2(p.x*20.-t*.30,y*1.2))-.5)+.45*(n(vec2(p.x*4.+t*.16,y*2.))-.5));}
 else{g+=.75*exp(-pow((p.x+p.y*.28-(fract(t*.075)*1.9-.3))/.09,2.))-.05;d.x=.0012*sin(t*.5+p.y*4.);}
 vec3 c=texture2D(pic,clamp(u+d,0.002,.998)).rgb;c*=max(g,.2);vec2 q=gl_FragCoord.xy;float s=h(q)+h(q+71.3)-1.,l=dot(c,vec3(.33));gl_FragColor=vec4(c+s*(.012+.022*sqrt(l*(1.2-l))),1.);}`;
const livePic = name => {
  const img = el('img', {src: `art/${name}.webp?v=3`, alt: '', draggable: 'false', decoding: 'async'}), box = el('span', {class: 'pic'}, img), set = LIVE[name]; if (!set || calm() || livePic.off) return box;
  let gl = null, on = false, raf = 0, last = 0, at = Math.random() * 40, put = null;
  const canvas = el('canvas');
  // Scale the picture down once, properly, to the size it is shown at
  const fit = im => { const c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height); return c; };
  const load = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
  const start = async () => {
    const [a, b] = await Promise.all([load(img.src), set[2] ? load(`art/${set[2]}.mask.webp?v=3`) : null]); if (!box.isConnected) return;
    // Only as many pixels as this spot on the screen can show
    canvas.width = Math.round(Math.min(a.naturalWidth, Math.max(700, box.offsetWidth, box.offsetHeight * 2.2) * Math.min(devicePixelRatio || 1, 2))); canvas.height = Math.round(canvas.width / 2.2);
    const g = canvas.getContext('webgl', {alpha: false, antialias: false, powerPreference: 'low-power'}); if (!g) return;
    const make = (kind, code) => { const s = g.createShader(kind); g.shaderSource(s, code); g.compileShader(s); return s; }, pr = g.createProgram();
    g.attachShader(pr, make(g.VERTEX_SHADER, 'attribute vec2 a;varying vec2 p;void main(){p=vec2(a.x*.5+.5,.5-a.y*.5);gl_Position=vec4(a,0,1);}')); g.attachShader(pr, make(g.FRAGMENT_SHADER, liveCode)); g.linkProgram(pr); if (!g.getProgramParameter(pr, g.LINK_STATUS)) return;
    g.useProgram(pr); g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW); const spot = g.getAttribLocation(pr, 'a'); g.enableVertexAttribArray(spot); g.vertexAttribPointer(spot, 2, g.FLOAT, false, 0, 0);
    [a, b].forEach((im, i) => { g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, g.createTexture()); for (const [k, v] of [[g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR]]) g.texParameteri(g.TEXTURE_2D, k, v); im ? g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, i ? im : fit(im)) : g.texImage2D(g.TEXTURE_2D, 0, g.RGB, 1, 1, 0, g.RGB, g.UNSIGNED_BYTE, new Uint8Array(3)); });
    put = n => g.getUniformLocation(pr, n); const u = {t: put('t')}; g.uniform1i(put('pic'), 0); g.uniform1i(put('mask'), 1); g.uniform1f(put('kind'), set[0]); g.uniform1f(put('power'), set[1]); const beat = put('beat'); g.viewport(0, 0, canvas.width, canvas.height); gl = g; put = u.t;
    canvas.addEventListener('webglcontextlost', () => { canvas.remove(); stop(); eye.disconnect(); });
    gl.beatAt = beat; frame(performance.now()); canvas.className = 'live'; box.append(canvas); if (on) run();
  };
  // Heart rate drives the pulse. Kept under two beats a second so it never flickers.
  const frame = now => { at += Math.min(.1, (now - (last || now)) / 1e3); last = now; gl.uniform1f(put, at); gl.uniform1f(gl.beatAt, Math.min(1.9, (livePic.bpm || 60) / 60)); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  // If this device cannot keep the page smooth, go back to the still picture and remember that until the page is reloaded.
  let slow = 0, seenAt = 0, n = 0, was = 0; const run = () => { cancelAnimationFrame(raf); last = was = n = 0; seenAt = performance.now(); const go = now => { raf = requestAnimationFrame(go); if (was && now - was < 400) n++; was = now; if (now - seenAt > 2500) { slow = n / 2.5 < 24 ? slow + 1 : 0; seenAt = now; n = 0; if (slow > 1) { livePic.off = true; stop(); eye.disconnect(); canvas.remove(); gl.getExtension('WEBGL_lose_context')?.loseContext(); return; } } if (!last || now - last > 30) frame(now); }; raf = requestAnimationFrame(go); }, stop = () => cancelAnimationFrame(raf);
  const eye = new IntersectionObserver(([e]) => { on = e.isIntersecting; if (!box.isConnected) { stop(); eye.disconnect(); gl?.getExtension('WEBGL_lose_context')?.loseContext(); return; } if (on && !box.begun) { box.begun = true; start().catch(() => {}); } on && gl ? run() : stop(); }); eye.observe(box); return box;
};
/* Below the fold, entrances wait until you scroll to them */
const seen = new IntersectionObserver(list => { for (const e of list) if (e.isIntersecting) { e.target.classList.remove('later'); seen.unobserve(e.target); } }, {rootMargin: '0px 0px -8% 0px'});
const waitToSee = root => { if (calm()) return; for (const e of root.querySelectorAll('.panel, .tile, .reasons, .plan, .gallery')) if (e.getBoundingClientRect().top > innerHeight) { e.classList.add('later'); seen.observe(e); } };
