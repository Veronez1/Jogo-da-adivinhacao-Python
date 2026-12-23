'use strict';
// ===== Carregamento de modelos, texturas e mapa =====
const CHARS = ['z1', 'z2', 'z3', 'z4', 'z5', 'z6', 's1', 's2', 's3', 's4'];
const RACKS = ['guns', 'cars', 'props'];
const A = { tex: {}, models: {}, racks: {}, level: null, signs: null, done: 0, total: 1 };

function assetBlob(name) { // no arquivo único os recursos vêm embutidos
  const e = window.HM_EMBED && window.HM_EMBED[name];
  if (e) { const b = b64buf(e); A.done += (MANIFEST[name] || 1); const t = name.endsWith('.webp') ? 'image/webp' : name.endsWith('.jpg') ? 'image/jpeg' : name.endsWith('.mp3') ? 'audio/mpeg' : 'application/json'; return Promise.resolve(new Blob([b], { type: t })); }
  const go = async n => {
    try {
      const r = await fetch('assets/' + (typeof NOMES === 'undefined' ? name : NOMES[name] || name)); if (!r.ok) throw new Error(r.status + ' ' + name);
      if (!r.body || !r.body.getReader) { const b = await r.blob(); A.done += MANIFEST[name] || b.size; return b; }
      const rd = r.body.getReader(), parts = []; let got = 0; const want = MANIFEST[name] || 0;
      for (; ;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); const add = Math.min(value.length, Math.max(0, want - got)); got += value.length; A.done += add; }
      A.done += Math.max(0, want - got); return new Blob(parts, { type: r.headers.get('content-type') || '' });
    } catch (e) { if (n > 0) { await new Promise(f => setTimeout(f, 700)); return go(n - 1); } throw e; }
  };
  return go(2);
}
async function assetImage(name, size) {
  const b = await assetBlob(name);
  try { if (size) return await createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none', resizeWidth: size, resizeHeight: size, resizeQuality: 'medium' }); return await createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); }
  catch (e) { const im = new Image(); im.src = URL.createObjectURL(b); await im.decode(); if (!size || im.width === size) return im; const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, size, size); return c; }
}
const assetJson = async n => { const j = JSON.parse(await (await assetBlob(n)).text()); return j && j.z ? desmonta(await descomprime(new Uint8Array(b64buf(j.z)), j.n)) : j; };

function texArray(layers, size, srgb, o) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.floor(Math.log2(size)) + 1, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, size, size, layers); texPar(gl.TEXTURE_2D_ARRAY, o); t.size = size; t.layers = layers; return t;
}
async function fillArray(t, names) {
  await Promise.all(names.map(async (n, i) => { if (!n) return; const im = await assetImage(n, t.size); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, t.size, t.size, 1, gl.RGBA, gl.UNSIGNED_BYTE, im); if (im.close) im.close(); }));
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
}
// uma folha com várias camadas lado a lado
async function fillSheet(t, name, cols) {
  const big = await assetImage(name), T = big.width / cols; let cv = null;
  // recorta pelo canvas: o Firefox ignora o recorte do createImageBitmap ao mandar para a placa de vídeo
  for (let i = 0; i < t.layers; i++) { const x = (i % cols) * T, y = Math.floor(i / cols) * T; if (!cv) { cv = document.createElement('canvas'); cv.width = cv.height = t.size; } const g = cv.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(big, x, y, T, T, 0, 0, t.size, t.size); const im = g.getImageData(0, 0, t.size, t.size);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, t.size, t.size, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(im.data.buffer)); }
  if (big.close) big.close(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
}
// monta VAO de um modelo esculpido (posição, uv, ossos)
function buildModel(m) {
  const P = new Uint16Array(b64buf(m.p)), U = new Uint16Array(b64buf(m.u)), I = new Uint16Array(b64buf(m.i)), n = m.nv, st = m.bi ? 20 : 12, buf = new ArrayBuffer(n * st), u16 = new Uint16Array(buf), u8 = new Uint8Array(buf);
  const BI = m.bi && new Uint8Array(b64buf(m.bi)), BW = m.bw && new Uint8Array(b64buf(m.bw));
  for (let i = 0; i < n; i++) { const o = i * st / 2; u16[o] = P[i * 3]; u16[o + 1] = P[i * 3 + 1]; u16[o + 2] = P[i * 3 + 2]; u16[o + 4] = U[i * 2]; u16[o + 5] = U[i * 2 + 1]; if (BI) for (let k = 0; k < 4; k++) { u8[i * st + 12 + k] = BI[i * 4 + k]; u8[i * st + 16 + k] = BW[i * 4 + k]; } }
  const o = { lo: m.lo, hi: m.hi, nv: n, ni: I.length, bones: m.bones, st, off: [0, 0, 0] };
  if (m.objs) { // separa os índices por objeto da prateleira
    const B = m.objs.map(() => []); const pos = i => [m.lo[0] + (m.hi[0] - m.lo[0]) * P[i * 3] / 65535, m.lo[1] + (m.hi[1] - m.lo[1]) * P[i * 3 + 1] / 65535, m.lo[2] + (m.hi[2] - m.lo[2]) * P[i * 3 + 2] / 65535];
    for (let t = 0; t < I.length; t += 3) { const a = pos(I[t]), b = pos(I[t + 1]), c = pos(I[t + 2]), x = (a[0] + b[0] + c[0]) / 3, y = (a[1] + b[1] + c[1]) / 3, z = (a[2] + b[2] + c[2]) / 3; let best = 0, bd = 1e9; m.objs.forEach((k, j) => { const dx = Math.max(k.o[0] + k.lo[0] - x, 0, x - k.o[0] - k.hi[0]), dy = Math.max(k.o[1] + k.lo[1] - y, 0, y - k.o[1] - k.hi[1]), dz = Math.max(k.o[2] + k.lo[2] - z, 0, z - k.o[2] - k.hi[2]), d = dx * dx + dy * dy + dz * dz; if (d < bd) { bd = d; best = j; } }); B[best].push(I[t], I[t + 1], I[t + 2]); }
    let s = 0; o.objs = m.objs.map((k, j) => { I.set(B[j], s); const r = { n: k.n, start: s, count: B[j].length, off: k.o, lo: k.lo, hi: k.hi, rad: Math.hypot(Math.max(-k.lo[0], k.hi[0]), Math.max(-k.lo[1], k.hi[1]), Math.max(-k.lo[2], k.hi[2])) }; s += B[j].length; return r; });
  }
  o.vao = gl.createVertexArray(); gl.bindVertexArray(o.vao); o.vb = bufferOf(buf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.UNSIGNED_SHORT, true, st, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.UNSIGNED_SHORT, true, st, 8);
  if (BI) { gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, false, st, 12); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, st, 16); }
  for (let k = 4; k < 10; k++) { gl.enableVertexAttribArray(k); gl.vertexAttribDivisor(k, 1); } o.ib = bufferOf(I, gl.ELEMENT_ARRAY_BUFFER); gl.bindVertexArray(null); return o;
}
function buildLevel(L) {
  for (const i of L.inst) if (i[0] === 0) i[0] = 1; // carros ficam na segunda prateleira
  const kinds = ['ground', 'wall', 'det', 'sign', 'fol']; L.groups = L.g.map((g, i) => {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao); bufferOf(b64buf(g.v)); const s = g.st, at = (l, n, t, nm, o) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, t, nm, s, o); };
    at(0, 3, gl.UNSIGNED_SHORT, true, 0); at(1, 2, gl.UNSIGNED_BYTE, false, 6); at(2, 3, gl.BYTE, true, 8); at(3, 1, gl.UNSIGNED_BYTE, true, 11); at(4, 2, i > 2 ? gl.UNSIGNED_SHORT : gl.SHORT, false, 12); if (i < 2) at(5, 2, gl.UNSIGNED_SHORT, false, 16); else at(5, 4, gl.UNSIGNED_BYTE, false, 16); at(6, 4, gl.UNSIGNED_BYTE, true, 20); if (i > 1) at(7, 4, gl.UNSIGNED_BYTE, true, 24);
    bufferOf(new Uint32Array(b64buf(g.i)), gl.ELEMENT_ARRAY_BUFFER); gl.bindVertexArray(null); g.v = g.i = null; return { kind: kinds[i], vao, ni: g.ni, ch: g.ch };
  });
  const p = L.probe, [nx, ny, nz] = p.n; const T3 = b => { const u = new Uint8Array(b), o = new Uint8Array(nx * ny * nz * 4); for (let i = 0; i < nx * ny * nz; i++) { o[i * 4] = u[i * 3]; o[i * 4 + 1] = u[i * 3 + 1]; o[i * 4 + 2] = u[i * 3 + 2]; o[i * 4 + 3] = 255; } // reordena para (x, y, z)
    const q = new Uint8Array(o.length); for (let z = 0; z < nz; z++)for (let y = 0; y < ny; y++)for (let x = 0; x < nx; x++) { const s = ((y * nz + z) * nx + x) * 4, d = ((z * ny + y) * nx + x) * 4; q[d] = o[s]; q[d + 1] = o[s + 1]; q[d + 2] = o[s + 2]; q[d + 3] = 255; }
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, t); gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, nx, ny, nz, 0, gl.RGBA, gl.UNSIGNED_BYTE, q); for (const [a, b2] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_3D, a, b2); return { t, u }; };
  const a = T3(b64buf(p.a)), d = T3(b64buf(p.d)), s = T3(b64buf(p.s)); A.tex.pa = a.t; A.tex.pd = d.t; A.tex.ps = s.t; L.probeCPU = { a: a.u, d: d.u, s: s.u, nx, ny, nz }; p.a = p.d = p.s = null; return L;
}
// luz no ponto (CPU): usada para direção das sombras e para os zumbis saberem se estão na luz
function probeAt(x, y, z, o) {
  const P = A.level.probeCPU, i = clamp(Math.round((x + 48) / 1.5 - .5), 0, 63), k = clamp(Math.round((z + 48) / 1.5 - .5), 0, 63), j = y < .9 ? 0 : y < 2 ? 1 : y < 3.6 ? 2 : y < 6.3 ? 3 : 4, q = ((j * 64 + k) * 64 + i) * 3, D = v => Math.pow(v / 255, 2.4) * 8, E = v => (v / 255 - .5) * 2.8;
  o.r = D(P.a[q]); o.g = D(P.a[q + 1]); o.b = D(P.a[q + 2]); o.dx = E(P.d[q]); o.dy = E(P.d[q + 1]); o.dz = E(P.d[q + 2]); o.sky = (P.s[q] / 255) ** 2; o.moon = P.s[q + 1] / 255; o.sun = P.s[q + 2] / 255; return o;
}
function noiseTex() { // ruído repetível de 3 canais
  const N = 256, d = new Uint8Array(N * N * 4), H = (x, y, s) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
  const vn = (x, y, p, s) => { const a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b, f = u * u * (3 - 2 * u), g = v * v * (3 - 2 * v), m = q => ((q % p) + p) % p; return lerp(lerp(H(m(a), m(b), s), H(m(a + 1), m(b), s), f), lerp(H(m(a), m(b + 1), s), H(m(a + 1), m(b + 1), s), f), g); };
  const fb = (u, v, f, s) => { let r = 0, a = .5, t = 0; for (let i = 0; i < 5; i++) { r += a * vn(u * f, v * f, f, s + i); t += a; f *= 2; a *= .5; } return r / t; };
  for (let y = 0; y < N; y++)for (let x = 0; x < N; x++) { const u = x / N, v = y / N, i = (y * N + x) * 4; for (let c = 0; c < 3; c++) { const n = fb(u, v, 4 + c * 3, 10 + c * 17); d[i + c] = clamp((n - .5) * 1.9 + .5, 0, 1) * 255; } d[i + 3] = H(x, y, 99) * 255; }
  return tex2D(N, N, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, d, { mip: 1, rep: 1 });
}
async function loadAll(q) {
  const pc = q.char <= 512, pr = q.rack <= 1024; // celulares baixam a versão menor das texturas
  const fora = new Set([...(pc ? ['ch_c.jpg', 'ch_n.jpg'] : ['ch_c_p.jpg', 'ch_n_p.jpg']), ...(pr ? RACKS.flatMap(r => [r + '_c.jpg', r + '_n.jpg']) : ['rk_c_p.jpg', 'rk_n_p.jpg'])]);
  A.total = Object.keys(MANIFEST).filter(k => !k.endsWith('.mp3') && !fora.has(k)).reduce((s, k) => s + MANIFEST[k], 0); A.done = 0; const T = A.tex;
  T.noise = noiseTex(); T.part = partAtlas();
  const g = [0, 1, 2, 3], w = 19, an = { mip: 1, rep: 1, aniso: q.aniso };
  T.gC = texArray(4, q.ground, true, an); T.gN = texArray(4, q.ground, false, an); T.wC = texArray(19, q.wall, true, an); T.wN = texArray(19, q.wall, false, an);
  const ch = { mip: 1, maxLod: 4 }; T.cC = texArray(10, q.char, true, ch); T.cN = texArray(10, q.char, false, ch); T.cM = texArray(10, Math.min(512, q.char), false, ch); T.lC = texArray(10, 256, true, ch); T.lN = texArray(10, 256, false, ch); T.lM = texArray(10, 256, false, ch);
  T.rC = texArray(3, q.rack, true, { mip: 1, aniso: 4 }); T.rN = texArray(3, Math.min(q.rack, 2048), false, { mip: 1, aniso: 2 }); T.rM = texArray(3, Math.min(1024, q.rack), false, { mip: 1 });
  const jobs = [];
  jobs.push(assetJson('level.json').then(l => { A.level = buildLevel(l); })); jobs.push(assetJson('models.json').then(m => { for (const n in m) { const b = buildModel(m[n]); if (m[n].objs) A.racks[n] = b; else A.models[n] = b; } }));
  jobs.push(assetJson('signs.json').then(s => { A.signs = s; }));
  const lm = (n, k) => assetImage(n).then(im => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, im); texPar(gl.TEXTURE_2D, {}); T[k] = t; }); jobs.push(lm('lm_a.jpg', 'la'), lm('lm_b.jpg', 'lb'));
  jobs.push(assetImage('signs.webp').then(im => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, im); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.generateMipmap(gl.TEXTURE_2D); texPar(gl.TEXTURE_2D, { mip: 1, aniso: q.aniso }); T.signs = t; }));
  jobs.push(assetBlob('figuras.webp').catch(() => { })); // figuras da loja: ficam no cache do navegador
  // as folhas grandes entram poucas por vez, para não estourar a memória do celular
  const fila = [[T.gC, 'chao_c', 2], [T.gN, 'chao_n', 2], [T.wC, 'parede_c', 5], [T.wN, 'parede_n', 5], [T.cC, pc ? 'ch_c_p' : 'ch_c', 4], [T.cN, pc ? 'ch_n_p' : 'ch_n', 4], [T.cM, 'ch_m', 4], [T.lC, 'lo_c', 4], [T.lN, 'lo_n', 4], [T.lM, 'lo_m', 4], [T.rM, 'rk_m', 3]];
  if (pr) fila.push([T.rC, 'rk_c_p', 3], [T.rN, 'rk_n_p', 3]); else jobs.push(fillArray(T.rC, RACKS.map(n => `${n}_c.jpg`)), fillArray(T.rN, RACKS.map(n => `${n}_n.jpg`))); void g; void w;
  let fi = 0; const puxa = async () => { while (fi < fila.length) { const [t, n, c] = fila[fi++]; await fillSheet(t, n + '.jpg', c); } }; jobs.push(puxa(), puxa(), puxa(), puxa());
  await Promise.all(jobs); A.obj = {}; RACKS.forEach((r, ri) => A.racks[r].objs.forEach((o, i) => { A.obj[o.n] = { rack: ri, i, ...o }; }));
}
// atlas de partículas: 8x8 células, desenhado aqui mesmo
function partAtlas() {
  const S = 1024, C = S / 8, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'); const cell = (n, f) => { g.save(); g.translate((n % 8) * C, (n >> 3) * C); g.beginPath(); g.rect(1, 1, C - 2, C - 2); g.clip(); g.translate(C / 2, C / 2); f(C / 2); g.restore(); };
  const rad = (r, st) => { const q = g.createRadialGradient(0, 0, 0, 0, 0, r); st.forEach(([a, b]) => q.addColorStop(a, b)); g.fillStyle = q; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill(); }; let s = 7; const R = (a = 1, b) => { s = (s * 16807) % 2147483647; const v = s / 2147483647; return b === undefined ? v * a : a + v * (b - a); };
  cell(0, r => rad(r * .96, [[0, 'rgba(255,255,255,1)'], [.18, 'rgba(255,255,255,.65)'], [.5, 'rgba(255,255,255,.16)'], [1, 'rgba(255,255,255,0)']])); // brilho
  for (let k = 1; k < 5; k++)cell(k, r => { for (let i = 0; i < 70; i++) { const a = R(TAU), d = Math.pow(R(), .6) * r * .58, x = Math.cos(a) * d, y = Math.sin(a) * d, q = R(r * .16, r * .42), v = R(150, 255) | 0; const h = g.createRadialGradient(x, y, 0, x, y, q); h.addColorStop(0, `rgba(${v},${v},${v},.13)`); h.addColorStop(1, `rgba(${v},${v},${v},0)`); g.fillStyle = h; g.fillRect(x - q, y - q, q * 2, q * 2); } }); // fumaça
  { // chama: língua de fogo rasgada por ruído, com miolo cheio e pontas soltas
    const nz = new Float32Array(4096); for (let i = 0; i < 4096; i++) nz[i] = R(); const vn = (x, y, z) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), h = (p, q) => nz[((p * 73 + q * 151 + z * 977) % 4096 + 4096) % 4096]; return lerp(lerp(h(i, j), h(i + 1, j), a), lerp(h(i, j + 1), h(i + 1, j + 1), a), b); }; const fb = (x, y, z) => vn(x, y, z) * .55 + vn(x * 2.1, y * 2.1, z + 3) * .28 + vn(x * 4.3, y * 4.3, z + 7) * .17;
    for (let k = 5; k < 8; k++) { const im = g.createImageData(C, C), D = im.data; for (let y = 0; y < C; y++)for (let x = 0; x < C; x++) { let u = x / C * 2 - 1; const v = 1 - y / C; u += (fb(u * 1.3 + 4, v * 2.4 + 9, k) - .5) * (.25 + v * 1.25); const w = .50 * Math.pow(Math.max(0, 1 - v * .98), .62) * (.35 + .65 * smooth(0, .22, v)) + .02; let a = clamp((w - Math.abs(u)) / (.10 + .34 * w), 0, 1); a = a * a * (3 - 2 * a); const f = fb(u * 3.2 + 11, v * 3.0 + 2, k + 20); a *= smooth(.18 + v * .30, .42 + v * .34, f + .22); a *= smooth(0, .10, v) * smooth(1, .80, v); const o = (y * C + x) * 4, h = 190 + 65 * Math.min(1, a * 1.3); D[o] = D[o + 1] = D[o + 2] = h; D[o + 3] = 255 * a; } g.putImageData(im, (k % 8) * C, (k >> 3) * C); } } // chama
  cell(8, r => { g.fillStyle = '#fff'; g.beginPath(); g.ellipse(0, 0, r * .10, r * .9, 0, 0, TAU); g.fill(); g.filter = 'blur(3px)'; g.beginPath(); g.ellipse(0, 0, r * .16, r * .92, 0, 0, TAU); g.globalAlpha = .4; g.fill(); }); // faísca
  cell(9, r => { for (let i = 0; i < 16; i++) { const a = i / 16 * TAU + R(-.1, .1), l = r * R(.45, .95); g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.moveTo(Math.cos(a - .13) * r * .2, Math.sin(a - .13) * r * .2); g.lineTo(Math.cos(a) * l, Math.sin(a) * l); g.lineTo(Math.cos(a + .13) * r * .2, Math.sin(a + .13) * r * .2); g.fill(); } rad(r * .5, [[0, 'rgba(255,255,255,1)'], [1, 'rgba(255,255,255,0)']]); }); // clarão do cano
  cell(10, r => { g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = r * .10; g.beginPath(); g.arc(0, 0, r * .80, 0, TAU); g.stroke(); g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = r * .24; g.beginPath(); g.arc(0, 0, r * .72, 0, TAU); g.stroke(); }); // anel
  cell(11, r => { g.fillStyle = '#fff'; g.beginPath(); g.ellipse(0, 0, r * .7, r * .42, 0, 0, TAU); g.fill(); }); // pétala
  cell(12, r => { rad(r * .95, [[0, 'rgba(255,255,255,.95)'], [.45, 'rgba(255,255,255,.55)'], [1, 'rgba(255,255,255,0)']]); }); // sombra/mancha suave
  cell(13, r => { for (let i = 0; i < 34; i++) { const a = R(TAU), d = r * Math.pow(R(), .8) * .85; g.fillStyle = `rgba(255,255,255,${R(.35, 1)})`; g.beginPath(); g.arc(Math.cos(a) * d, Math.sin(a) * d, R(1, r * .11), 0, TAU); g.fill(); } rad(r * .52, [[0, 'rgba(255,255,255,1)'], [.7, 'rgba(255,255,255,.8)'], [1, 'rgba(255,255,255,0)']]); }); // respingo
  cell(14, r => { rad(r * .30, [[0, 'rgba(255,255,255,1)'], [.55, 'rgba(255,255,255,.95)'], [1, 'rgba(255,255,255,0)']]); g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1.6; for (let i = 0; i < 9; i++) { const a = R(TAU); let x = 0, y = 0; g.beginPath(); g.moveTo(0, 0); for (let k = 1; k < 4; k++) { x += Math.cos(a + R(-.5, .5)) * r * .2; y += Math.sin(a + R(-.5, .5)) * r * .2; g.lineTo(x, y); } g.stroke(); } }); // furo de bala
  cell(15, r => { for (let i = 0; i < 60; i++) { const a = R(TAU), d = Math.pow(R(), .7) * r * .7, q = R(r * .1, r * .34); const x = Math.cos(a) * d, y = Math.sin(a) * d, h = g.createRadialGradient(x, y, 0, x, y, q); h.addColorStop(0, 'rgba(255,255,255,.22)'); h.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = h; g.fillRect(x - q, y - q, q * 2, q * 2); } }); // queimado
  cell(16, r => { g.fillStyle = '#fff'; for (let i = 0; i < 5; i++) { const a = i / 5 * TAU - PI / 2; g.beginPath(); g.moveTo(Math.cos(a) * r * .9, Math.sin(a) * r * .9); g.lineTo(Math.cos(a + .63) * r * .36, Math.sin(a + .63) * r * .36); g.lineTo(0, 0); g.lineTo(Math.cos(a - .63) * r * .36, Math.sin(a - .63) * r * .36); g.fill(); } }); // estrela
  cell(17, r => { g.fillStyle = '#fff'; g.fillRect(-r * .26, -r * .8, r * .52, r * 1.6); g.fillRect(-r * .8, -r * .26, r * 1.6, r * .52); }); // cruz
  cell(18, r => { g.fillStyle = '#fff'; g.fillRect(-r * .18, -r * .55, r * .36, r * 1.1); g.beginPath(); g.arc(0, -r * .55, r * .18, 0, TAU); g.fill(); }); // cápsula
  cell(19, r => { g.strokeStyle = '#fff'; g.lineWidth = r * .09; g.beginPath(); g.arc(0, 0, r * .82, 0, TAU); g.stroke(); g.lineWidth = r * .05; for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; g.beginPath(); g.moveTo(Math.cos(a) * r * .55, Math.sin(a) * r * .55); g.lineTo(Math.cos(a) * r * .72, Math.sin(a) * r * .72); g.stroke(); } }); // marcador no chão
  cell(20, r => { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -r * .85); g.lineTo(r * .7, r * .3); g.lineTo(r * .25, r * .2); g.lineTo(r * .25, r * .85); g.lineTo(-r * .25, r * .85); g.lineTo(-r * .25, r * .2); g.lineTo(-r * .7, r * .3); g.fill(); }); // seta
  cell(21, r => { rad(r * .98, [[0, 'rgba(255,255,255,0)'], [.62, 'rgba(255,255,255,.04)'], [.86, 'rgba(255,255,255,.55)'], [.95, 'rgba(255,255,255,.2)'], [1, 'rgba(255,255,255,0)']]); }); // onda de choque
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D); texPar(gl.TEXTURE_2D, { mip: 1, maxLod: 5 }); return t;
}
