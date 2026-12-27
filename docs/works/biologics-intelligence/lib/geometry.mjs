import { sub, add, mv, unit, dot, dist, norm, scale, cross, center, limit, region } from './math.mjs';
/* Geometry only. No atom coordinates are inferred. Ribbons are display guides
   through observed Cα traces, with breaks at gaps. Saving an overlay exports
   the original coordinates after the stated rigid transformation. */
const lerp = (a, b, s) => a.map((x, i) => (1 - s) * x + s * b[i]);
const mix = (a, b, s) => a + (b - a) * s;
const rad = Math.PI / 180;
export const colors = {
  partner: '#57d6c9',
  ab: '#b4aaff',
  model: '#ff855d',
  loop: '#ffc65c',
  fr: '#8daafa',
  cdr1: '#7ac3ff',
  cdr2: '#ec9bed',
  point: '#fff6c5',
  reference: '#7ce0d1',
  cool: '#85c9ec',
  hot: '#f76d60',
};
export const rgb = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
export const heat = (v) => lerp(rgb('#64c9dc'), rgb('#ff9365'), limit(v, 0, 1));
const project = (v, t) => sub(v, scale(t, dot(v, t)));
function tangentFrame(axis) {
  const x = unit(axis),
    y = unit(cross(Math.abs(x[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0], x));
  return [x, y, cross(x, y)];
}
export function initialView(main, other, angle = 32, tilt = 0) {
  if (!other?.length)
    return [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ];
  const [x, u, v] = tangentFrame(sub(center(main), center(other)));
  const y = add(scale(u, Math.cos(tilt * rad)), scale(v, Math.sin(tilt * rad)));
  const a = angle * rad;
  return [
    add(scale(x, Math.cos(a)), scale(y, -Math.sin(a))),
    add(scale(x, Math.sin(a)), scale(y, Math.cos(a))),
    cross(x, y),
  ];
}
export function turn(m, yaw, pitch) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw),
    a = Math.cos(pitch),
    b = Math.sin(pitch);
  const x = add(scale(m[0], c), scale(m[2], s)),
    z = add(scale(m[0], -s), scale(m[2], c));
  return [x, add(scale(m[1], a), scale(z, b)), add(scale(m[1], -b), scale(z, a))];
}
function cm(a, b, c, d, t) {
  const t2 = t * t,
    t3 = t2 * t;
  return b.map(
    (v, j) =>
      v +
      0.5 *
        ((c[j] - a[j]) * t +
          (2 * a[j] - 5 * v + 4 * c[j] - d[j]) * t2 +
          (3 * v - 3 * c[j] + d[j] - a[j]) * t3),
  );
}
function strip(segment, options, mesh) {
  if (segment.length < 2) return;
  const { tube = false, size = 0.37 } = options;
  const last = segment.length - 1,
    sample = (i) => segment[limit(i, 0, last)],
    ca = (i) => sample(i).p;
  // Smooth strand zig-zag using one local weighted average for the ribbon
  // guide only. The point markers remain at the measured Cα coordinates.
  const pts = segment.map((r, i) => {
    if (!i || i === last || tube) return r.p;
    const weight = r.ss === 'E' ? 0.49 : r.ss === 'H' ? 0.18 : 0.16;
    return lerp(r.p, lerp(ca(i - 1), ca(i + 1), 0.5), weight);
  });
  const at = (i) => pts[limit(i, 0, last)],
    dirs = [];
  for (let i = 0; i <= last; i++) {
    const t = unit(sub(at(i + 1), at(i - 1)));
    const prev = dirs.at(-1);
    let guide = sample(i).co;
    if (!guide || norm(project(guide, t)) < 0.1 || sample(i).ss === 'C' || tube)
      guide = prev || tangentFrame(t)[1];
    if (sample(i).ss === 'H' && !tube) {
      const helix = project(sub(ca(i + 2), ca(i - 2)), t);
      if (norm(helix) > 0.3) guide = helix;
    }
    let x = unit(project(guide, t));
    if (norm(x) < 0.5) x = tangentFrame(t)[1];
    if (prev && dot(prev, x) < 0) x = scale(x, -1);
    dirs.push(x);
  }
  const dir = (i) => dirs[limit(i, 0, last)];
  const subdivisions = tube ? 4 : 6,
    sides = tube ? 8 : 12;
  const rings = [];
  for (let k = 0; k <= last * subdivisions; k++) {
    const i = Math.min(last - 1, Math.floor(k / subdivisions)),
      f = k / subdivisions - i,
      j = i + (f >= 0.5 ? 1 : 0);
    const p = cm(at(i - 1), at(i), at(i + 1), at(i + 2), f);
    const d = unit(lerp(dir(i), dir(i + 1), f));
    const base = sample(j);
    let w = size,
      h = size;
    if (!tube) {
      const width = (idx) => (sample(idx).ss === 'E' ? 1.35 : sample(idx).ss === 'H' ? 1.16 : 0.39);
      const height = (idx) => (sample(idx).ss === 'C' ? 0.39 : 0.225);
      w = mix(width(i), width(i + 1), f);
      h = mix(height(i), height(i + 1), f);
      if (sample(i).ss === 'E' && sample(i + 1).ss !== 'E') w = Math.max(0.33, 2.26 * (1 - f));
      else if (sample(i + 1).ss === 'E' && sample(i + 2).ss !== 'E' && f > 0.79)
        w = mix(w, 2.26, (f - 0.79) / 0.21);
      if (base.emphasis && base.ss === 'C') {
        w *= 1.34;
        h *= 1.34;
      }
    }
    rings.push({ p, d, w, h, c: base.color, id: base.id });
  }
  const ring = (i) => rings[limit(i, 0, rings.length - 1)];
  for (let k = 0; k < rings.length; k++) {
    const { p, d, w, h, c, id } = rings[k];
    const t = unit(sub(ring(k + 1).p, ring(k - 1).p)),
      b = unit(cross(t, d)),
      a = unit(cross(b, t));
    const offset = mesh.vertices.length;
    for (let i = 0; i < sides; i++) {
      const ang = (2 * Math.PI * i) / sides,
        s = Math.sin(ang),
        co = Math.cos(ang);
      const pos = add(p, add(scale(a, co * w), scale(b, s * h)));
      const normal = unit(add(scale(a, co / w), scale(b, s / h)));
      mesh.vertices.push({ p: pos, n: normal, c, id });
      if (k) {
        const v = offset + i,
          u = offset + ((i + 1) % sides);
        mesh.faces.push(v - sides, v, u, u, u - sides, v - sides);
      }
    }
    if (k === 0 || k === rings.length - 1) {
      for (let i = 1; i < sides - 1; i++) mesh.faces.push(offset, offset + i, offset + i + 1);
    }
  }
}
export function makeMesh(chain, options = {}) {
  const mesh = { vertices: [], faces: [] };
  let part = [];
  for (let i = 0; i < chain.xyz.length; i++) {
    const p = chain.xyz[i],
      last = part.at(-1);
    if (!p || (last && dist(last.p, p) > 4.65) || options.breaks?.has(i)) {
      strip(part, options, mesh);
      part = [];
    }
    if (!p) continue;
    const loop = chain.imgt && region(chain.imgt[i]) === 'CDR3';
    let color = options.colorAt ? options.colorAt(i) : options.color;
    if (!color) color = colors.ab;
    part.push({
      p,
      id: (options.pickOffset || 0) + i + 1,
      ss: chain.ss?.[i] || 'C',
      co: chain.co?.[i],
      emphasis: loop,
      color: typeof color === 'string' ? rgb(color) : color,
    });
  }
  strip(part, options, mesh);
  return mesh;
}
export function camera(groups, m, width, height, fill = 0.88) {
  const all = groups.flat().filter(Boolean);
  const c = center(all),
    ps = all.map((p) => mv(m, sub(p, c)));
  const spans = [0, 1, 2].map((i) => {
    const a = ps.map((v) => v[i]),
      lo = Math.min(...a),
      hi = Math.max(...a);
    return [hi - lo, (hi + lo) / 2];
  });
  const shift = spans.reduce((q, s, i) => add(q, scale(m[i], s[1])), c);
  const factor = fill * Math.min(width / (4 + spans[0][0]), height / (4 + spans[1][0]));
  return { target: shift, factor };
}
// CPU z-buffer and smooth shading for identical offline / mobile rendering
// without WebGL availability or third-party molecule services.
export function raster(
  meshes,
  { width: w, height: h, m, target, factor, marker, dim = 0, shade = true },
) {
  const pixels = w * h,
    buffer = new Uint8ClampedArray(pixels * 4),
    depth = new Float32Array(pixels).fill(-1e9);
  const ids = new Uint32Array(pixels),
    halfW = w * 0.5,
    halfH = h * 0.5;
  const tx = mv(m, target);
  const projectPoint = (p) => [
    halfW + (dot(m[0], p) - tx[0]) * factor,
    halfH - (dot(m[1], p) - tx[1]) * factor,
    (dot(m[2], p) - tx[2]) * factor,
  ];
  for (const mesh of meshes) {
    const n = mesh.vertices.length;
    const xyz = new Float32Array(n * 3),
      nr = new Float32Array(n * 3);
    for (let i = 0, k = 0; i < n; i++, k += 3) {
      const v = mesh.vertices[i],
        p = v.p;
      xyz[k] = halfW + (dot(m[0], p) - tx[0]) * factor;
      xyz[k + 1] = halfH - (dot(m[1], p) - tx[1]) * factor;
      xyz[k + 2] = (dot(m[2], p) - tx[2]) * factor;
      nr[k] = dot(m[0], v.n);
      nr[k + 1] = dot(m[1], v.n);
      nr[k + 2] = dot(m[2], v.n);
    }
    const f = mesh.faces;
    for (let t = 0; t < f.length; t += 3) {
      const a = 3 * f[t],
        b = 3 * f[t + 1],
        c = 3 * f[t + 2];
      const ax = xyz[a],
        ay = xyz[a + 1],
        bx = xyz[b],
        by = xyz[b + 1],
        cx = xyz[c],
        cy = xyz[c + 1];
      const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))),
        x1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx)));
      const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))),
        y1 = Math.min(h - 1, Math.floor(Math.max(ay, by, cy)));
      if (x1 < x0 || y1 < y0) continue;
      const area = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (Math.abs(area) < 1e-5) continue;
      const ia = 1 / area,
        col = mesh.vertices[f[t + 1]].c,
        id = mesh.vertices[f[t + 1]].id;
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) * ia;
          if (u < -0.0001) continue;
          const v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) * ia,
            l = 1 - u - v;
          if (v < -0.0001 || l < -0.0001) continue;
          const k = w * y + x,
            z = u * xyz[a + 2] + v * xyz[b + 2] + l * xyz[c + 2];
          if (z <= depth[k]) continue;
          depth[k] = z;
          ids[k] = id;
          const nx = u * nr[a] + v * nr[b] + l * nr[c],
            ny = u * nr[a + 1] + v * nr[b + 1] + l * nr[c + 1],
            nz = u * nr[a + 2] + v * nr[b + 2] + l * nr[c + 2];
          const inv = (nz < 0 ? -1 : 1) / Math.sqrt(nx * nx + ny * ny + nz * nz + 0.000001);
          const light = Math.max(0, (-0.42 * nx + 0.61 * ny + 0.675 * nz) * inv);
          const edge = 1 - nz * inv;
          const spec =
            Math.max(0, (-0.23 * nx + 0.332 * ny + 0.915 * nz) * inv) ** 26 * 48 + edge ** 4 * 24;
          const illum =
            (0.44 + 0.59 * light + 0.09 * nz * inv) * limit(0.94 + (0.007 * z) / factor, 0.62, 1.055);
          const idx = 4 * k;
          buffer[idx] = col[0] * illum + spec;
          buffer[idx + 1] = col[1] * illum + spec;
          buffer[idx + 2] = col[2] * illum + spec + 4;
          buffer[idx + 3] = 255;
        }
    }
  }
  if (shade) {
    // Screen-space depth cue. Does not alter atom positions.
    const d = Math.max(2, Math.round(factor * 0.78)),
      q = Math.round(d * 0.67);
    const offsets = [-d, d, -w * d, w * d, (w + 1) * q, (w - 1) * q, (-w + 1) * q, (-w - 1) * q];
    for (let k = 0; k < pixels; k++)
      if (ids[k]) {
        let ao = 0;
        for (const a of offsets) {
          const dz = (depth[k + a] - depth[k]) / factor;
          if (dz > 0.8 && dz < 12) ao += (12 - dz) * 0.004;
        }
        const p = 4 * k;
        buffer[p] *= 1 - ao;
        buffer[p + 1] *= 1 - ao;
        buffer[p + 2] *= 1 - 0.85 * ao;
      }
  }
  return { buffer, ids, project: projectPoint, width: w, height: h };
}
