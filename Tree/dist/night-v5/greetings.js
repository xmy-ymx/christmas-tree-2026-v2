'use strict';
const personalDefaults = { to: '', from: '', wish: '愿这个冬夜，有一束光专为你亮起。' };
const TreeLetter = (() => {
  const id = 'tree-data';
  const previewKey = 'christmas-tree-preview-v6';
  function capture(app) {
    const round = (v) => Math.round(v * 1000000) / 1000000;
    return {
      v: 6,
      t: app.tone,
      a: round(app.angle % (Math.PI * 2)),
      n: [app.fields.to, app.fields.wish, app.fields.from],
      d: app.drops.map((p) => [Night.palette[p.color].id, round(p.y)]),
      o: app.ornaments.map((p) => [p.id, round(p.x), round(p.y), round(p.z)]),
      g: app.galaxyMode === 'constellation' ? 'constellation' : 'meteor',
      p: app.photo || '',
    };
  }
  // The Worker build reuses this exact check before accepting image data.
  function validPhoto(photo) {
    if (photo === '') return true;
    const prefix = 'data:image/jpeg;base64,';
    const limit = 240 * 1024;
    if (typeof photo !== 'string' || !photo.startsWith(prefix) || photo.length > prefix.length + 4 * Math.ceil(limit / 3)) return false;
    const encoded = photo.slice(prefix.length);
    if (encoded.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) return false;
    let bytes;
    try {
      bytes = atob(encoded);
    } catch {
      return false;
    }
    const byte = (at) => bytes.charCodeAt(at);
    const word = (at) => byte(at) * 256 + byte(at + 1);
    if (bytes.length < 12 || bytes.length > limit || word(0) !== 0xffd8 || word(bytes.length - 2) !== 0xffd9) return false;
    let dimensions = false;
    for (let offset = 2; offset < bytes.length - 2;) {
      if (byte(offset++) !== 0xff) return false;
      while (byte(offset) === 0xff) offset++;
      const marker = byte(offset++);
      const length = word(offset);
      if (!Number.isFinite(length) || length < 2 || offset + length > bytes.length - 2) return false;
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
        if (length < 11 || byte(offset + 2) !== 8) return false;
        const height = word(offset + 3), width = word(offset + 5);
        if (!height || !width || height > 1000 || width > 1000) return false;
        dimensions = true;
      }
      if (marker === 0xda) return dimensions && length >= 8 && offset + length < bytes.length - 2;
      offset += length;
    }
    return false;
  }
  function base64(bytes) {
    let binary = '';
    for (let i = 0; i < bytes.length; i += 8192)
      binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  async function encode(data, compact = true) {
    const raw = new TextEncoder().encode(JSON.stringify(data));
    if (compact && typeof CompressionStream === 'function') {
      try {
        const stream = new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'));
        const packed = new Uint8Array(await new Response(stream).arrayBuffer());
        if (packed.length < raw.length) return 'z' + base64(packed);
      } catch {}
    }
    return 'j' + base64(raw);
  }
  async function inflateLegacy(bytes) {
    const chunks = [];
    let size = 0;
    function append(part) {
      size += part.length;
      if (size > 2200000) throw Error('这条链接过长。');
      chunks.push(part);
    }
    if (typeof DecompressionStream === 'function') {
      const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          append(value);
        }
      } catch (error) {
        await reader.cancel().catch(() => {});
        throw error;
      } finally {
        reader.releaseLock();
      }
    } else {
      // Earlier shared URLs carry a zlib stream. Decode it entirely on the recipient's device.
      const inflater = new pako.Inflate({ windowBits: 15 });
      inflater.onData = append;
      if (!inflater.push(bytes, true) || !inflater.ended || inflater.err) throw Error('这条祝福链接不完整。');
    }
    return new Uint8Array(await new Blob(chunks).arrayBuffer());
  }
  async function decode(value) {
    if (typeof value !== 'string' || value.length > 1700000 || !/^[jz][A-Za-z0-9_-]+$/.test(value))
      throw Error('这条祝福链接不完整。');
    const bin = atob(value.slice(1).replace(/-/g, '+').replace(/_/g, '/'));
    const raw = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const bytes = value[0] === 'z' ? await inflateLegacy(raw) : raw;
    const data = JSON.parse(new TextDecoder().decode(bytes));
    if (!data || ![5, 6].includes(data.v) || !Array.isArray(data.d) || !Array.isArray(data.o) || !Array.isArray(data.n))
      throw Error('这条祝福链接不完整。');
    return data;
  }
  function unpack(data) {
    const good = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi;
    const drops = [];
    for (const row of data.d) {
      if (!Array.isArray(row)) continue;
      const [id, y] = row,
        color = Night.palette.findIndex((p) => p.id === id);
      if (color >= 0 && good(y, 0, 1))
        drops.push({ color, y, side: 0, time: -20, seed: 0, from: { x: 0.5, y: 0.5 } });
    }
    const ornaments = [];
    for (const row of data.o) {
      if (!Array.isArray(row)) continue;
      const [id, x, y, z] = row;
      if (Night.ornamentKinds.has(id) && good(x, -1, 1) && good(y, -0.1, 1.2) && good(z, -1, 1))
        ornaments.push({ id, x, y, z, time: -20 });
    }
    const text = (v, size) => (typeof v === 'string' ? v.slice(0, size) : '');
    return {
      drops,
      ornaments,
      tone: crownTones.some((c) => c.id === data.t) ? data.t : 'gold',
      angle: good(data.a, -8, 8) ? data.a : 0.36,
      galaxyMode: data.v === 6 && data.g === 'constellation' ? 'constellation' : 'meteor',
      photo: data.v === 6 && validPhoto(data.p) ? data.p : '',
      fields: {
        to: text(data.n[0], 48),
        wish: text(data.n[1], 360) || personalDefaults.wish,
        from: text(data.n[2], 48),
      },
    };
  }
  function previewData() {
    const snapshot = sessionStorage.getItem(previewKey);
    if (!snapshot) throw Error('请从制作页重新打开预览。');
    return JSON.parse(snapshot);
  }
  async function previewUrl(gift, tile) {
    if (tile) {
      try {
        // The new tab owns the private preview; its URL contains no photo or greeting.
        tile.sessionStorage.setItem(previewKey, JSON.stringify(gift));
        return new URL('./tree-letter.html?preview=1', location.href).href;
      } catch {
        // Blob previews also work in browsers with restricted session storage.
      }
    }
    return URL.createObjectURL(await recipientFile(gift));
  }
  async function recipientFile(gift) {
    const response = await fetch('./tree-letter.html');
    if (!response.ok) throw Error('独立网页读取失败，请重试。');
    const shell = await response.text(),
      marker = '<script type="application/json" id="' + id + '">null</script>';
    if (!shell.includes(marker)) throw Error('暂时没有可保存的收件网页。');
    const data = JSON.stringify(gift).replace(/[<>&\u2028\u2029]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
    const content = shell.replace(marker, () => '<script type="application/json" id="' + id + '">' + data + '</script>');
    return new Blob([content], { type: 'text/html;charset=utf-8' });
  }
  async function download(gift, to) {
    const local = URL.createObjectURL(await recipientFile(gift)),
      a = document.createElement('a');
    a.href = local;
    a.download =
      (to
        ? '送给' +
          String(to)
            .replace(/[\\/:*?"<>|]/g, '')
            .slice(0, 32)
        : '送给你') + '的圣诞树.html';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(local), 60000);
  }
  return { capture, encode, decode, unpack, validPhoto, previewData, previewUrl, download };
})();
