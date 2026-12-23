'use strict';
(() => {
  const $ = (id) => document.getElementById(id),
    stage = $('night'),
    hint = $('direction');
  const embedded = $('tree-data').textContent.trim();
  const example = TreeLetter.unpack(JSON.parse($('tree-example').textContent));
  const exampleTitle = Night.palette[example.drops[0].color].name + '圣诞树 · 示例';
  let gift = null;
  let revision = 0;
  const scene = new SnowScene($('land'), $('photons'), $('air'));
  const galaxy = new GalaxyExperience(stage);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)'),
    music = new WinterMusic();
  const start = performance.now();
  let at = -0.2,
    last = 0,
    angle = 0,
    skyTurn = 0,
    skySpin = 0,
    skyLast = -Infinity,
    spin = 0,
    spread = 0,
    opened = false,
    drag = null,
    fireCount = 0,
    fires = [];
  let w = 0,
    h = 0;
  function resize() {
    const rect = stage.getBoundingClientRect();
    if (rect.width === w && rect.height === h) return;
    w = rect.width;
    h = rect.height;
    scene.resize(
      w,
      h,
      Math.min(devicePixelRatio || 1, 1.6, Math.sqrt(2450000 / (w * h))),
      w > 800 ? 0.548 : 0.5
    );
  }
  resize();
  new ResizeObserver(resize).observe(stage);
  const viewer = {
    get gift() {
      return gift;
    },
    scene,
    galaxy,
    get state() {
      return { angle, skyTurn, spread, opened, fires: fires.length, tide: galaxy.tide };
    },
  };
  const now = () => (performance.now() - start) / 1000;
  const formationDuration = () => reduced.matches ? 1.2 : 9;
  function settleView() {
    at = Math.min(at, now() - formationDuration());
    document.documentElement.classList.remove('lighting-tree');
  }
  function expand(val) {
    opened = val;
    galaxy.reset();
    // Keep the letter and any attached picture with the completed tree.
    // Nothing floats on top of the stars when the sky opens.
    document.querySelector('.letter').hidden = val;
    $('view-photo').hidden = val || !gift?.photo;
    if ($('shared-photo').open) $('shared-photo').close();
    skySpin = 0;
    skyLast = -Infinity;
    spin = 0;
    $('spread').textContent = val ? '收拢光树' : '展开星河';
    $('spread').setAttribute('aria-pressed', String(val));
    hint.textContent = val
      ? '横拖转动 · 长按聚星 · 松手散开 · 轻点收回'
      : '左右滑动转树 · 轻点树身展开';
  }
  async function openLetter() {
    const request = ++revision;
    let contents = example,
      note = '';
    try {
      const query = new URLSearchParams(location.search);
      const code = embedded !== 'null' ? JSON.parse(embedded) :
        query.has('preview') ? TreeLetter.previewData() : new URLSearchParams(location.hash.slice(1)).get('t');
      if (code !== null) {
        const saved = typeof code === 'string' ? await TreeLetter.decode(code) : code;
        if (!saved || ![5, 6].includes(saved.v) || !Array.isArray(saved.n)) throw Error('无效的祝福作品');
        contents = TreeLetter.unpack(saved);
      } else if (new URLSearchParams(location.search).has('gift')) {
        note = '祝福链接缺了一段。请朋友重新复制完整链接，即可看见专属的树。';
      }
    } catch {
      note = '这份祝福暂时读不出来。可以重新打开完整链接，或打开朋友保存的 HTML 文件。';
    }
    // A compressed gift may finish decoding after a second gift was opened.
    if (request !== revision) return;
    gift = contents;
    if (gift.photo) $('shared-picture').src = gift.photo;
    else $('shared-picture').removeAttribute('src');
    if (drag && stage.hasPointerCapture(drag.id)) stage.releasePointerCapture(drag.id);
    drag = null;
    angle = gift.angle;
    skyTurn = 0;
    spread = 0;
    fires = [];
    fireCount = 0;
    at = now() - 0.2;
    expand(false);
    document.documentElement.classList.toggle('lighting-tree', !note);
    const { to, wish, from } = gift.fields;
    const isExample = contents === example;
    $('to').textContent = isExample ? exampleTitle : to ? '致 ' + to : '送给你';
    $('wish').textContent = note || wish;
    $('from').textContent = from ? '— ' + from : '';
    document.title = isExample ? exampleTitle : to ? '送给' + to + '的圣诞树' : '送给你的圣诞树';
    $('reader-controls').hidden = false;
    window.giftTree = viewer;
  }
  if (embedded === 'null') window.addEventListener('hashchange', openLetter);
  openLetter();
  $('spread').onclick = () => {
    settleView();
    expand(!opened);
  };
  $('replay').onclick = () => {
    at = now();
    spread = 0;
    expand(false);
    fires = [];
    document.documentElement.classList.add('lighting-tree');
  };
  $('audio').onclick = async () => {
    try {
      await music.enable(!music.on);
      $('audio').setAttribute('aria-pressed', String(music.on));
      $('audio').textContent = music.on ? '关闭音乐' : '开启音乐';
    } catch {}
  };
  $('view-photo').onclick = () => {
    if (gift?.photo && !opened) $('shared-photo').showModal();
  };
  $('close-photo').onclick = () => $('shared-photo').close();
  $('shared-photo').onclick = e => {
    if (e.target === $('shared-photo')) $('shared-photo').close();
  };
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && opened) {
      cancelPointer();
      expand(false);
    }
  });
  function stagePoint(event) {
    const rect = stage.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }
  function turnSky(dx) {
    if (galaxy.tide.held) return;
    const t = now(), step = dx / w * 2.55;
    const dt = Night.clamp(t - skyLast, .014, .075);
    skyTurn += step;
    skySpin = Night.clamp(step / dt * .58, -1.35, 1.35);
    skyLast = t;
  }
  stage.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0 || drag) return;
    e.preventDefault();
    settleView();
    stage.setPointerCapture(e.pointerId);
    const p = stagePoint(e);
    drag = { id: e.pointerId, x: p.x, x0: p.x, y0: p.y, dist: 0 };
    if (opened) galaxy.press(p.x, p.y);
    spin = skySpin = 0;
  };
  stage.onpointermove = (e) => {
    if (!e.isPrimary) return;
    const p = stagePoint(e);
    if (opened) galaxy.point(p.x, p.y);
    if (!drag || e.pointerId !== drag.id) return;
    const dx = p.x - drag.x;
    drag.dist = Math.max(drag.dist, Math.hypot(p.x - drag.x0, p.y - drag.y0));
    if (opened && !galaxy.tide.held && drag.dist >= 7) {
      galaxy.cancelWait();
      turnSky(drag.turning ? dx : p.x - drag.x0);
      drag.turning = true;
    } else if (!opened && drag.dist > 5) {
      const a = (dx / scene.box.tall) * 2.7;
      angle += a;
      spin = Night.clamp(a * 3.6, -1, 1);
    }
    drag.x = p.x;
  };
  stage.onpointerup = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const p = stagePoint(e), b = scene.box, s = (p.y - b.top) / b.tall;
    const clicked = drag.dist < 7 && Math.hypot(p.x - drag.x0, p.y - drag.y0) < 9;
    if (opened) {
      galaxy.point(p.x, p.y);
      if (!galaxy.release('pointer')) {
        if (clicked) expand(false);
        else if (p.x !== drag.x) turnSky(p.x - (drag.turning ? drag.x : drag.x0));
      }
    } else if (clicked) {
      if (s > -0.11 && s < 1.1 && Math.abs(p.x - b.cx) < b.tall * (b.xScale || 1) * (0.11 + 0.35 * Night.clamp(s)))
        expand(true);
      else {
        fires = fires.slice(-15);
        fires.push(makeSkyFire(p.x / w, p.y / h, now(), fireCount++, Math.random()));
        music.chime('fire');
      }
    }
    if (stage.hasPointerCapture(e.pointerId)) stage.releasePointerCapture(e.pointerId);
    drag = null;
  };
  stage.oncontextmenu = e => {
    if (opened && drag) e.preventDefault();
  };
  function cancelPointer() {
    skySpin = 0;
    galaxy.release('pointer');
    if (drag && stage.hasPointerCapture(drag.id)) stage.releasePointerCapture(drag.id);
    drag = null;
  }
  stage.onpointercancel = stage.onlostpointercapture = e => {
    if (e.pointerId === drag?.id) cancelPointer();
  };
  window.addEventListener('blur', cancelPointer);
  window.addEventListener('pagehide', () => music.enable(false));
  function frame() {
    requestAnimationFrame(frame);
    if (!gift || document.hidden || !w) return;
    const t = now(),
      dt = Math.min(0.09, t - last);
    if (dt < 0.014) return;
    last = t;
    const growth = Night.smooth(0, formationDuration(), t - at);
    if (t - at >= formationDuration() + (reduced.matches ? 0 : 0.55))
      document.documentElement.classList.remove('lighting-tree');
    spread = Night.mix(spread, opened ? 1 : 0, 1 - Math.exp(-dt * (reduced.matches ? 9 : opened ? 1.68 : 2.05)));
    if (spread < 0.001) spread = 0;
    if (opened) {
      if (reduced.matches || galaxy.tide.held) skySpin = 0;
      else if (t - skyLast > .065) {
        if (!drag) skyTurn += skySpin * dt;
        skySpin *= Math.exp(-dt * (drag ? 24 : 7.4));
      }
    } else {
      angle += spin * dt;
      spin *= Math.exp(-6 * dt);
    }
    fires = fires.filter((f) => t - f.time < f.life);
    const state = {
      time: t,
      growth,
      angle,
      skyTurn,
      scatter: spread,
      expanded: opened,
      tide: galaxy.tide,
      galaxyMode: gift.galaxyMode,
      streamLight: 0,
      tone: gift.tone,
      motion: reduced.matches ? 0.2 : 1,
      drops: gift.drops,
      ornaments: gift.ornaments,
      items: [],
      trail: [],
      fires,
      crown: { time: at, x: 0.5, y: 0.09 },
      decorating: false,
    };
    scene.draw(state);
    galaxy.draw(scene, state);
  }
  requestAnimationFrame(frame);
})();
