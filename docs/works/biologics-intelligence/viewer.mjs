import { $, $$, click, on, clean, t, esc, icon, ib, save } from './ui.mjs';
import { limit, center } from './lib/math.mjs';
import { colors, makeMesh, initialView, camera, turn, raster } from './lib/geometry.mjs';
export function stage(name, subtitle, legend) {
  return (
    '<section class="mol" id="mol"><div class="mol-head"><div class="mol-name"><b>' +
    esc(name) +
    '</b><span>' +
    esc(subtitle) +
    '</span></div><div class="view-tools">' +
    ib('play3d', t('自动旋转', 'Auto-rotate'), 'play') +
    ib('minus3d', t('缩小', 'Zoom out'), 'minus') +
    ib('plus3d', t('放大', 'Zoom in'), 'plus') +
    ib('reset3d', t('恢复视角', 'Reset camera'), 'reset') +
    ib('snap3d', t('导出坐标视图 PNG', 'Save view as PNG'), 'camera') +
    ib('full3d', t('放大查看', 'Expand viewer'), 'fullscreen') +
    '</div></div><div id="scene"><canvas id="molecule" tabindex="0" aria-label="' +
    esc(
      name + ' ' + t('三维结构，拖动或用方向键旋转', '3D structure. Drag or use arrow keys to rotate'),
    ) +
    '"></canvas><div class="mol-tip" hidden></div>' +
    '<div class="scene-hint">' +
    icon('spin', 15) +
    t('拖动旋转 · 点选残基', 'Drag to rotate · Pick a residue') +
    '</div></div>' +
    '<div class="mol-legend">' +
    legend
      .map(
        ([key, label, color, on]) =>
          '<button data-layer="' +
          key +
          '" aria-pressed="' +
          on +
          '"><span style="--c:' +
          color +
          '"></span>' +
          esc(label) +
          '</button>',
      )
      .join('') +
    '</div></section>'
  );
}
export function showModel(config) {
  const el = $('#molecule'),
    scene = $('#scene'),
    wrap = $('#mol'),
    ctx = el.getContext('2d'),
    tip = $('.mol-tip', scene);
  const { primary, other, id, mode = 'vhh', pick, caption, rotation = [24, 0] } = config;
  let meshes = [],
    orient,
    zoom = 1,
    spin = false,
    raf = 0,
    done = false,
    last = 0,
    timer = 0,
    marker = config.marker,
    frame;
  const pointers = new Map();
  let held,
    dragged = false,
    lastDistance = 0;
  const groups = () => [...config.layers()].filter((x) => x.on);
  function updateMeshes() {
    meshes = groups().map((x) => makeMesh(x.chain, x.opts));
  }
  function reset() {
    orient = initialView(primary.xyz, other?.xyz, ...rotation);
    zoom = 1;
    if (mode === 'ref') orient = turn(orient, 0.3, -0.35);
  }
  function shot(width, height, quick = false) {
    const home =
      mode === 'ref'
        ? turn(initialView([], []), 0.3, -0.35)
        : initialView(primary.xyz, other?.xyz, ...rotation);
    const view = groups()
      .filter((g) => g.fit !== false)
      .map((g) => g.chain.xyz);
    if (!view.length) view.push(...groups().map((g) => g.chain.xyz));
    if (!view.length) view.push(primary.xyz);
    const base = camera(view, home, width, height, mode === 'ref' ? 0.86 : 0.92);
    const factor = base.factor * zoom;
    return {
      ...raster(meshes, { width, height, m: orient, target: base.target, factor, shade: !quick }),
      factor,
    };
  }
  function decorate(c, frame, ratio) {
    const w = frame.width,
      h = frame.height;
    if (marker?.length) {
      const xy = marker.map(frame.project);
      c.save();
      c.lineWidth = 1.45 * ratio;
      if (xy.length > 1) {
        c.strokeStyle = '#ffdf91';
        c.setLineDash([4 * ratio, 3 * ratio]);
        c.beginPath();
        c.moveTo(xy[0][0], xy[0][1]);
        c.lineTo(xy[1][0], xy[1][1]);
        c.stroke();
        c.setLineDash([]);
      }
      xy.forEach(([x, y], i) => {
        c.fillStyle = i ? colors.model : '#fff7b4';
        c.strokeStyle = '#0a1525';
        c.beginPath();
        c.arc(x, y, 4 * ratio, 0, Math.PI * 2);
        c.fill();
        c.stroke();
        if (!i) {
          c.strokeStyle = '#fff';
          c.beginPath();
          c.arc(x, y, 7 * ratio, 0, Math.PI * 2);
          c.stroke();
        }
      });
      c.restore();
    }
    c.save();
    const length = frame.factor * (frame.factor * 10 > 78 * ratio ? 5 : 10);
    const start = w - length - 21 * ratio,
      y = h - 17 * ratio;
    c.lineWidth = 1.1 * ratio;
    c.strokeStyle = '#acc3d5';
    c.fillStyle = '#c6d9e4';
    c.beginPath();
    c.moveTo(start, y - 3 * ratio);
    c.lineTo(start, y);
    c.lineTo(start + length, y);
    c.lineTo(start + length, y - 3 * ratio);
    c.stroke();
    c.textAlign = 'center';
    c.font = 12 * ratio + 'px Arial';
    c.fillText((length / frame.factor).toFixed(0) + ' Å', start + length / 2, y - 6 * ratio);
    c.restore();
  }
  function draw(quick = false) {
    if (done || !scene.clientWidth || !scene.clientHeight) return;
    const density = quick
      ? Math.min(1.05, 600 / scene.clientWidth)
      : Math.min(2.2, 1900 / scene.clientWidth, 1350 / scene.clientHeight);
    const w = Math.max(1, Math.round(scene.clientWidth * density)),
      h = Math.max(1, Math.round(scene.clientHeight * density));
    if (w !== el.width || h !== el.height) {
      el.width = w;
      el.height = h;
    }
    frame = shot(w, h, quick);
    const im = new ImageData(frame.buffer, w, h);
    ctx.putImageData(im, 0, 0);
    if (!quick) decorate(ctx, frame, density);
  }
  function queue(quick = false) {
    if (raf || done) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      draw(quick && !!(pointers.size || spin));
      if (spin) animate();
    });
  }
  let visible=true;
  function visibility(){
    if(!visible||document.hidden){cancelAnimationFrame(raf);raf=0}
    else queue();
  }
  const viewport=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;visibility()});
  viewport.observe(scene);
  document.addEventListener('visibilitychange',visibility);
  function animate() {
    if (!visible || document.hidden || !spin || done || raf) return;
    raf = requestAnimationFrame((now) => {
      raf = 0;
      if (now - last > 38) {
        orient = turn(orient, 0.017, 0);
        draw(true);
        last = now;
      }
      animate();
    });
  }
  function stop() {
    spin = false;
    cancelAnimationFrame(raf);
    raf = 0;
    $('#play3d', wrap).innerHTML = icon('play');
    $('#play3d', wrap).setAttribute('aria-pressed', 'false');
  }
  function hit(e) {
    if (!frame) return;
    const rect = el.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) * el.width) / rect.width),
      y = Math.round(((e.clientY - rect.top) * el.height) / rect.height);
    for (let r = 0; r <= 7; r++)
      for (const [a, b] of [
        [r, 0],
        [-r, 0],
        [0, r],
        [0, -r],
      ]) {
        const value = frame.ids[(y + b) * frame.width + x + a];
        if (value) return [Math.floor(value / 10000), (value % 10000) - 1];
      }
  }
  function hide() {
    tip.hidden = true;
  }
  function hover(e) {
    const h = hit(e);
    if (!h || spin) {
      hide();
      return;
    }
    const text = caption(...h);
    if (!text) {
      hide();
      return;
    }
    tip.textContent = text;
    tip.hidden = false;
    const box = el.getBoundingClientRect();
    tip.style.left =
      limit(e.clientX - box.left + 10, 4, Math.max(5, box.width - tip.offsetWidth - 4)) + 'px';
    tip.style.top =
      limit(e.clientY - box.top - 40, 3, Math.max(4, box.height - tip.offsetHeight - 4)) + 'px';
  }
  function expand() {
    const large = wrap.classList.toggle('large');
    document.body.classList.toggle('stage-open', large);
    $('#full3d').setAttribute('aria-pressed', String(large));
    queue();
  }
  function key(e) {
    if (e.key === 'Escape' && wrap.classList.contains('large')) {
      expand();
      return;
    }
    if (e.target !== el) return;
    const xy = {
      ArrowLeft: [-0.13, 0],
      ArrowRight: [0.13, 0],
      ArrowUp: [0, -0.13],
      ArrowDown: [0, 0.13],
    };
    if (xy[e.key]) {
      e.preventDefault();
      stop();
      orient = turn(orient, ...xy[e.key]);
      queue();
    }
    if (['+', '-', '='].includes(e.key)) {
      zoom = limit(zoom * (e.key === '-' ? 0.85 : 1.18), 0.45, 4);
      queue();
    }
  }
  const pairDist = () => {
    const [a, b] = [...pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  on(el, 'pointerdown', (e) => {
    stop();
    hide();
    el.setPointerCapture(e.pointerId);
    held = { x: e.clientX, y: e.clientY };
    pointers.set(e.pointerId, held);
    dragged = pointers.size > 1;
    lastDistance = pairDist();
  });
  on(el, 'pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) {
      hover(e);
      return;
    }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size > 1) {
      const d = pairDist();
      if (lastDistance > 1) zoom = limit((zoom * d) / lastDistance, 0.45, 4);
      lastDistance = d;
      dragged = true;
    } else {
      dragged ||= Math.hypot(e.clientX - held.x, e.clientY - held.y) > 3;
      if (dragged) orient = turn(orient, (e.clientX - p.x) * 0.012, (e.clientY - p.y) * 0.012);
    }
    if (dragged) queue(true);
  });
  function release(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (!dragged && e.type === 'pointerup') {
      const p = hit(e);
      if (p) {
        pick(...p);
        hover(e);
      }
    }
    if (!pointers.size) queue();
  }
  on(el, 'pointerup', release);
  on(el, 'pointercancel', release);
  on(el, 'pointerleave', hide);
  el.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey && document.activeElement !== el && !wrap.classList.contains('large')) return;
      e.preventDefault();
      zoom = limit(zoom * Math.exp(-e.deltaY * 0.0015), 0.45, 4);
      queue();
    },
    { passive: false },
  );
  click('play3d', () => {
    if (spin) {
      stop();
      queue();
      return;
    }
    spin = true;
    hide();
    $('#play3d').innerHTML = icon('pause');
    $('#play3d').setAttribute('aria-pressed', 'true');
    animate();
  });
  click('reset3d', () => {
    stop();
    reset();
    queue();
  });
  click('plus3d', () => {
    zoom = limit(zoom * 1.22, 0.45, 4);
    queue();
  });
  click('minus3d', () => {
    zoom = limit(zoom / 1.22, 0.45, 4);
    queue();
  });
  click('full3d', expand);
  click('snap3d', () => {
    stop();
    draw();
    const canvas = document.createElement('canvas');
    canvas.width = 1900;
    canvas.height = 1300;
    const ctx = canvas.getContext('2d'),
      out = shot(1900, 1120);
    const layer = document.createElement('canvas');
    layer.width = 1900;
    layer.height = 1120;
    layer.getContext('2d').putImageData(new ImageData(out.buffer, 1900, 1120), 0, 0);
    ctx.fillStyle = '#112234';
    ctx.fillRect(0, 0, 1900, 1300);
    ctx.drawImage(layer, 0, 90);
    ctx.fillStyle = '#f2fbff';
    ctx.font = '600 38px sans-serif';
    ctx.fillText(id, 56, 66);
    ctx.font = '25px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#bcd1db';
    ctx.fillText('Biologics Intelligence   /   2.0', 1840, 64);
    let x = 56;
    ctx.textAlign = 'left';
    for (const b of $$('.mol-legend button[aria-pressed="true"]', wrap)) {
      ctx.fillStyle = $('span', b).style.getPropertyValue('--c');
      ctx.fillRect(x, 1245, 22, 22);
      ctx.fillStyle = 'white';
      ctx.fillText(b.textContent, x + 34, 1265);
      x += 80 + ctx.measureText(b.textContent).width;
    }
    canvas.toBlob((blob) => save(id.replace(/[^a-z0-9]+/gi, '-') + '.png', blob));
  });
  $$('.mol-legend button', wrap).forEach((b) =>
    on(b, 'click', () => {
      const active = b.getAttribute('aria-pressed') === 'true';
      if (!config.toggle(b.dataset.layer, !active)) return;
      b.setAttribute('aria-pressed', String(!active));
      updateMeshes();
      queue();
    }),
  );
  const obs = new ResizeObserver(() => queue());
  obs.observe(scene);
  window.addEventListener('keydown', key);
  clean(() => {
    done = true;
    viewport.disconnect();
    document.removeEventListener('visibilitychange',visibility);
    obs.disconnect();
    cancelAnimationFrame(raf);
    window.removeEventListener('keydown', key);
    document.body.classList.remove('stage-open');
  });
  updateMeshes();
  reset();
  draw();
  return {
    select: (p) => {
      marker = p;
      queue();
    },
    clear: () => {
      marker = null;
      queue();
    },
    refresh: () => {
      updateMeshes();
      queue();
    },
  };
}
