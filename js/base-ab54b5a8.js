'use strict';
// ===== ALERTA BRANCO · matemática, utilidades e ajudantes de WebGL =====
const PI = Math.PI, TAU = PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const sat = v => v < 0 ? 0 : v > 1 ? 1 : v;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const rand = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const irand = n => (Math.random() * n) | 0;
const pick = a => a[(Math.random() * a.length) | 0];
const wrapA = a => { a = (a + PI) % TAU; if (a < 0) a += TAU; return a - PI; };
const dampA = (a, b, k, dt) => a + wrapA(b - a) * (1 - Math.exp(-k * dt));
const hyp = Math.hypot;

// ruído suave 1D para tremores
const _ns = new Float32Array(256).map(() => Math.random() * 2 - 1);
const noise1 = x => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return lerp(_ns[i & 255], _ns[(i + 1) & 255], u); };

const vec = (x = 0, y = 0, z = 0) => [x, y, z];
const vadd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vmul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vlen = a => Math.hypot(a[0], a[1], a[2]);
const vnorm = a => { const l = vlen(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vmix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

// matrizes 4x4 em coluna
const M4 = {
  mul(a, b, o = new Float32Array(16)) {
    for (let c = 0; c < 4; c++) { const x = b[c * 4], y = b[c * 4 + 1], z = b[c * 4 + 2], w = b[c * 4 + 3]; for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * x + a[4 + r] * y + a[8 + r] * z + a[12 + r] * w; } return o;
  },
  persp(fy, asp, n, f) { const t = 1 / Math.tan(fy / 2), o = new Float32Array(16); o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f); return o; },
  view(eye, fwd, up) { const z = vnorm(vmul(fwd, -1)), x = vnorm(vcross(up, z)), y = vcross(z, x); return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -vdot(x, eye), -vdot(y, eye), -vdot(z, eye), 1]); },
  inv(m) { // inversa geral
    const o = new Float32Array(16), [a, b, c, d, e, f, g, h, i, j, k, l, n, p, q, r] = m;
    const A = a * f - b * e, B = a * g - c * e, C = a * h - d * e, D = b * g - c * f, E = b * h - d * f, F = c * h - d * g, G = i * p - j * n, H = i * q - k * n, I = i * r - l * n, J = j * q - k * p, K = j * r - l * p, L = k * r - l * q;
    let t = A * L - B * K + C * J + D * I - E * H + F * G; t = 1 / t;
    o[0] = (f * L - g * K + h * J) * t; o[1] = (c * K - b * L - d * J) * t; o[2] = (p * F - q * E + r * D) * t; o[3] = (k * E - j * F - l * D) * t;
    o[4] = (g * I - e * L - h * H) * t; o[5] = (a * L - c * I + d * H) * t; o[6] = (q * C - n * F - r * B) * t; o[7] = (i * F - k * C + l * B) * t;
    o[8] = (e * K - f * I + h * G) * t; o[9] = (b * I - a * K - d * G) * t; o[10] = (n * E - p * C + r * A) * t; o[11] = (j * C - i * E - l * A) * t;
    o[12] = (f * H - e * J - g * G) * t; o[13] = (a * J - b * H + c * G) * t; o[14] = (p * B - n * D - q * A) * t; o[15] = (i * D - j * B + k * A) * t; return o;
  },
  pt(m, p) { const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]; return [(m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w, (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w, (m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]) / w, w]; }
};
// matrizes 3x4 (linhas) usadas em ossos e objetos: [r00 r01 r02 tx, r10 ...]
const A34 = {
  id: () => { const o = new Float32Array(12); o[0] = o[5] = o[10] = 1; return o; },
  mul(a, b, o) { // o = a*b
    const a0 = a[0], a1 = a[1], a2 = a[2], a3 = a[3], a4 = a[4], a5 = a[5], a6 = a[6], a7 = a[7], a8 = a[8], a9 = a[9], a10 = a[10], a11 = a[11];
    const b0 = b[0], b1 = b[1], b2 = b[2], b3 = b[3], b4 = b[4], b5 = b[5], b6 = b[6], b7 = b[7], b8 = b[8], b9 = b[9], b10 = b[10], b11 = b[11];
    o[0] = a0 * b0 + a1 * b4 + a2 * b8; o[1] = a0 * b1 + a1 * b5 + a2 * b9; o[2] = a0 * b2 + a1 * b6 + a2 * b10; o[3] = a0 * b3 + a1 * b7 + a2 * b11 + a3;
    o[4] = a4 * b0 + a5 * b4 + a6 * b8; o[5] = a4 * b1 + a5 * b5 + a6 * b9; o[6] = a4 * b2 + a5 * b6 + a6 * b10; o[7] = a4 * b3 + a5 * b7 + a6 * b11 + a7;
    o[8] = a8 * b0 + a9 * b4 + a10 * b8; o[9] = a8 * b1 + a9 * b5 + a10 * b9; o[10] = a8 * b2 + a9 * b6 + a10 * b10; o[11] = a8 * b3 + a9 * b7 + a10 * b11 + a11; return o;
  },
  // rotação Z*Y*X (graus de liberdade de junta) + translação
  euler(rx, ry, rz, tx, ty, tz, o) { const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
    o[0] = cy * cz; o[1] = sx * sy * cz - cx * sz; o[2] = cx * sy * cz + sx * sz; o[3] = tx; o[4] = cy * sz; o[5] = sx * sy * sz + cx * cz; o[6] = cx * sy * sz - sx * cz; o[7] = ty; o[8] = -sy; o[9] = sx * cy; o[10] = cx * cy; o[11] = tz; return o; },
  yaw(a, s, x, y, z, o = new Float32Array(12)) { const c = Math.cos(a) * s, n = Math.sin(a) * s; o[0] = c; o[1] = 0; o[2] = n; o[3] = x; o[4] = 0; o[5] = s; o[6] = 0; o[7] = y; o[8] = -n; o[9] = 0; o[10] = c; o[11] = z; return o; },
  // base (colunas x,y,z) + posição
  basis(x, y, z, p, s = 1, o = new Float32Array(12)) { for (let i = 0; i < 3; i++) { o[i * 4] = x[i] * s; o[i * 4 + 1] = y[i] * s; o[i * 4 + 2] = z[i] * s; o[i * 4 + 3] = p[i]; } return o; },
  pt(m, x, y, z) { return [m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11]]; },
  dir(m, x, y, z) { return [m[0] * x + m[1] * y + m[2] * z, m[4] * x + m[5] * y + m[6] * z, m[8] * x + m[9] * y + m[10] * z]; },
  invRigid(a, o) { const s = 1 / (a[0] * a[0] + a[4] * a[4] + a[8] * a[8]); for (let i = 0; i < 3; i++)for (let j = 0; j < 3; j++)o[i * 4 + j] = a[j * 4 + i] * s; for (let i = 0; i < 3; i++)o[i * 4 + 3] = -(o[i * 4] * a[3] + o[i * 4 + 1] * a[7] + o[i * 4 + 2] * a[11]); return o; }
};
const b64buf = s => { if (s instanceof ArrayBuffer) return s; const b = atob(s), n = b.length, o = new Uint8Array(n); for (let i = 0; i < n; i++)o[i] = b.charCodeAt(i); return o.buffer; };
// descompressão: a do navegador ou, em aparelhos antigos, a nossa
async function descomprime(u8, n) {
  if (typeof DecompressionStream === 'function') { try { return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()); } catch (e) { } }
  const out = new Uint8Array(n); let ip = 2, op = 0, bb = 0, bc = 0; const bits = k => { while (bc < k) { bb |= u8[ip++] << bc; bc += 8; } const v = bb & ((1 << k) - 1); bb >>>= k; bc -= k; return v; };
  const tree = L => { const c = new Uint16Array(16), of = new Uint16Array(16), sy = new Uint16Array(L.length); for (const l of L) c[l]++; c[0] = 0; for (let i = 1; i < 16; i++) of[i] = of[i - 1] + c[i - 1]; L.forEach((l, i) => { if (l) sy[of[l]++] = i; }); return { c, sy }; };
  const dec = t => { let code = 0, first = 0, idx = 0; for (let l = 1; l < 16; l++) { code |= bits(1); const c = t.c[l]; if (code - c < first) return t.sy[idx + (code - first)]; idx += c; first += c; first <<= 1; code <<= 1; } throw new Error('zip'); };
  const LB = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258], LE = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0], DB = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577], DE = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
  let last = 0; while (!last) { last = bits(1); const ty = bits(2); if (ty === 0) { bb = 0; bc = 0; const l = u8[ip] | u8[ip + 1] << 8; ip += 4; out.set(u8.subarray(ip, ip + l), op); ip += l; op += l; continue; } let lt, dt; if (ty === 1) { lt = tree([...Array(144).fill(8), ...Array(112).fill(9), ...Array(24).fill(7), ...Array(8).fill(8)]); dt = tree(Array(30).fill(5)); } else { const nl = bits(5) + 257, nd = bits(5) + 1, nc = bits(4) + 4, cl = Array(19).fill(0), od = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]; for (let i = 0; i < nc; i++) cl[od[i]] = bits(3); const ct = tree(cl), L = []; while (L.length < nl + nd) { const s = dec(ct); if (s < 16) L.push(s); else { const v = s === 16 ? L[L.length - 1] : 0; let r = s === 16 ? 3 + bits(2) : s === 17 ? 3 + bits(3) : 11 + bits(7); while (r--) L.push(v); } } lt = tree(L.slice(0, nl)); dt = tree(L.slice(nl)); } for (; ;) { const s = dec(lt); if (s < 256) out[op++] = s; else if (s === 256) break; else { const l = LB[s - 257] + bits(LE[s - 257]), d = dec(dt), D = DB[d] + bits(DE[d]); for (let i = 0; i < l; i++, op++) out[op] = out[op - D]; } } } return out;
}
// geometria compactada: bytes por canal, em diferenças
function desmonta(u) {
  const hn = new DataView(u.buffer, u.byteOffset).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(u.subarray(4, 4 + hn))), B0 = 4 + hn; const dec = ([o, len, mode, st]) => { let s = B0 + o; if (mode === 1) { const out = new Uint8Array(len), n = len / st; for (let c = 0; c < st; c++) { let p = 0; for (let i = 0, k = c; i < n; i++, k += st) { p = (p + u[s++]) & 255; out[k] = p; } } return out.buffer; } if (mode > 1) { const n = mode === 2 ? len / 4 : len / 2, out = mode === 2 ? new Uint32Array(n) : new Uint16Array(n); let a = 0; for (let i = 0; i < n; i++) { const v = (u[s + i] | u[s + n + i] << 8 | u[s + 2 * n + i] << 16 | u[s + 3 * n + i] << 24) >>> 0; a += (v >>> 1) ^ -(v & 1); out[i] = a; } return out.buffer; } return u.slice(s, s + len).buffer; };
  const anda = o => { for (const k in o) { const v = o[k]; if (v && typeof v === 'object') { if (Array.isArray(v.b)) o[k] = dec(v.b); else if (!Array.isArray(v) || typeof v[0] === 'object') anda(v); } } return o; }; return anda(h);
}
const store = { get(k, d) { try { const v = localStorage.getItem('hm_' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('hm_' + k, JSON.stringify(v)); } catch (e) { } } };
const isTouch = (() => { try { return matchMedia('(pointer:coarse)').matches || ('ontouchstart' in window && navigator.maxTouchPoints > 0 && !matchMedia('(pointer:fine)').matches); } catch (e) { return 'ontouchstart' in window; } })();

// ---------- WebGL ----------
let gl = null;
const GLX = { hdr: true, aniso: null, maxAniso: 1 };
function glInit(canvas) {
  gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  if (!gl) return false;
  const f = gl.getExtension('EXT_color_buffer_float'), h = gl.getExtension('EXT_color_buffer_half_float');
  GLX.hdr = !!(f || h); GLX.full = !!f; gl.getExtension('OES_texture_float_linear');
  GLX.aniso = gl.getExtension('EXT_texture_filter_anisotropic'); if (GLX.aniso) GLX.maxAniso = gl.getParameter(GLX.aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
  const d = gl.getExtension('WEBGL_debug_renderer_info'); GLX.name = d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : ''; GLX.maxSamples = gl.getParameter(gl.MAX_SAMPLES); return true;
}
function program(vs, fs, defs = '', nome = '') {
  const mk = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, '#version 300 es\nprecision highp float;precision highp int;precision mediump sampler2DArray;precision mediump sampler3D;precision highp sampler2DShadow;\n' + defs + '\n' + s); gl.compileShader(o); return o; };
  const v = mk(gl.VERTEX_SHADER, vs), f = mk(gl.FRAGMENT_SHADER, fs), p = gl.createProgram(); gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p);
  const P = { p, v, f, nome, u: {} };
  P.fin = () => { if (P.ok) return P; if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { const e = (gl.getShaderInfoLog(v) || '') + (gl.getShaderInfoLog(f) || '') + (gl.getProgramInfoLog(p) || ''); console.error('shader ' + nome + ': ' + e); throw new Error('shader ' + nome + ' ' + e.slice(0, 400)); }
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); P.u[a.name.replace('[0]', '')] = gl.getUniformLocation(p, a.name); } P.ok = true; return P; };
  return P;
}
function tex2D(w, h, ifmt, fmt, type, data, o = {}) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); const lv = o.mip ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1; gl.texStorage2D(gl.TEXTURE_2D, lv, ifmt, w, h);
  if (data) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, fmt, type, data); texPar(gl.TEXTURE_2D, o); if (o.mip && data) gl.generateMipmap(gl.TEXTURE_2D); t.w = w; t.h = h; return t;
}
function texPar(tg, o) {
  gl.texParameteri(tg, gl.TEXTURE_MIN_FILTER, o.near ? gl.NEAREST : o.mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(tg, gl.TEXTURE_MAG_FILTER, o.near ? gl.NEAREST : gl.LINEAR);
  const w = o.rep ? gl.REPEAT : gl.CLAMP_TO_EDGE; gl.texParameteri(tg, gl.TEXTURE_WRAP_S, w); gl.texParameteri(tg, gl.TEXTURE_WRAP_T, w); if (o.aniso && GLX.aniso) gl.texParameterf(tg, GLX.aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(o.aniso, GLX.maxAniso)); if (o.maxLod !== undefined) gl.texParameterf(tg, gl.TEXTURE_MAX_LOD, o.maxLod);
}
function fbo(tex, depth) { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); if (tex) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); if (depth) gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, depth); return f; }
function bufferOf(data, target = 34962, usage = 35044) { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, usage); return b; }
