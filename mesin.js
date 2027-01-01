// Mesin video Racikin: baca file, analisis suara, gambar frame, campur audio, ekspor MP4.
// Semuanya berjalan di perangkat pengguna.
import { Input, Output, BlobSource, ALL_FORMATS, CanvasSink, AudioBufferSink, CanvasSource, AudioBufferSource,
  Mp4OutputFormat, BufferTarget, canEncodeVideo, canEncodeAudio } from 'mediabunny';

export const HZ = 48000;
export const FPS = 30;
export const RASIO = { '9:16': [1080, 1920], '4:5': [1080, 1350], '1:1': [1080, 1080], '16:9': [1920, 1080] };
const HURUF = "'Plus Jakarta Sans', system-ui, sans-serif";
const jepit = (x, a, b) => Math.min(b, Math.max(a, x));

/* ---------- baca file ---------- */
export async function bukaVideo(file) {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  if (!(await input.canRead())) throw new Error('Format file ini tidak dikenali. Pakai MP4, MOV, atau WebM.');
  const v = await input.getPrimaryVideoTrack();
  if (!v) throw new Error('File ini tidak berisi gambar video.');
  if (!(await v.canDecode())) throw new Error('Jenis video ini tidak bisa dibuka di browser ini. Coba Chrome terbaru, atau rekam dengan format "paling kompatibel" (H.264).');
  const a = await input.getPrimaryAudioTrack();
  const audio = a && (await a.canDecode()) ? a : null;
  const w = await v.getDisplayWidth(), h = await v.getDisplayHeight();
  const awal = Math.max(0, await v.getFirstTimestamp());
  const dur = (await v.computeDuration()) - 0.04;
  if (!(dur > 0.2)) throw new Error('Videonya terlalu pendek.');
  const gambar = [];
  const sink = new CanvasSink(v, w >= h ? { height: 120 } : { width: 90 });
  for (const f of [0.1, 0.35, 0.6, 0.85]) {
    const c = await sink.getCanvas(awal + dur * f).catch(() => null);
    if (c) { const k = document.createElement('canvas'); k.width = c.canvas.width; k.height = c.canvas.height; k.getContext('2d').drawImage(c.canvas, 0, 0); gambar.push(k.toDataURL('image/jpeg', 0.7)); }
  }
  return { input, v, a: audio, w, h, dur, gambar };
}

export async function bukaAudio(blob, ctx) {
  try { return await ctx.decodeAudioData(await blob.arrayBuffer()); } catch (e) { /* coba pembaca video */ }
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  if (!(await input.canRead())) throw new Error('File suara ini tidak bisa dibuka. Pakai MP3, WAV, atau M4A.');
  const a = await input.getPrimaryAudioTrack();
  if (!a || !(await a.canDecode())) throw new Error('Tidak ada suara yang bisa dibaca di file ini.');
  return potongAudio(a, 0, await a.computeDuration());
}

async function potongAudio(track, dari, sampai) {
  const sr = await track.getSampleRate(), ch = Math.min(2, await track.getNumberOfChannels());
  const buf = new AudioBuffer({ length: Math.max(1, Math.ceil((sampai - dari) * sr)), sampleRate: sr, numberOfChannels: ch });
  for await (const w of new AudioBufferSink(track).buffers(dari, sampai)) {
    let at = Math.round((w.timestamp - dari) * sr);
    for (let c = 0; c < ch; c++) {
      let d = w.buffer.getChannelData(Math.min(c, w.buffer.numberOfChannels - 1));
      let p = at;
      if (p < 0) { d = d.subarray(-p); p = 0; }
      if (p < buf.length && d.length) buf.copyToChannel(d.length > buf.length - p ? d.slice(0, buf.length - p) : d, c, p);
    }
  }
  return buf;
}

/* ---------- analisis suara untuk edit otomatis ---------- */
const LANGKAH = 0.05;
export async function kerasSuara(src) {
  if (src.keras !== undefined) return src.keras;
  if (!src.a) return (src.keras = null);
  const n = Math.ceil(src.dur / LANGKAH) + 1, jum = new Float64Array(n), isi = new Uint32Array(n);
  for await (const w of new AudioBufferSink(src.a).buffers(0, src.dur)) {
    const d = w.buffer.getChannelData(0), sr = w.buffer.sampleRate;
    for (let i = 0; i < d.length; i += 4) { const k = Math.floor((w.timestamp + i / sr) / LANGKAH); if (k >= 0 && k < n) { jum[k] += d[i] * d[i]; isi[k]++; } }
  }
  return (src.keras = Float32Array.from(jum, (x, i) => Math.sqrt(x / Math.max(1, isi[i]))));
}

// Bagian yang ada bicaranya: [{a, b, e}] atau null kalau rekamannya tidak berisi bicara yang jelas.
export function bagianBicara(keras, dur) {
  if (!keras) return null;
  const u = Array.from(keras).sort((x, y) => x - y), q = (p) => u[Math.floor((u.length - 1) * p)];
  const lantai = q(0.15), puncak = q(0.95);
  if (puncak < 0.012 || puncak < lantai * 2.2) return null;
  const batas = lantai + (puncak - lantai) * 0.14, r = [];
  for (let i = 0; i < keras.length; i++) {
    if (keras[i] < batas) continue;
    const t = i * LANGKAH, z = r[r.length - 1];
    if (z && (t - z.b <= 0.6 || (z.b - z.a < 1.1 && t - z.b < 1.4))) z.b = t + LANGKAH; else r.push({ a: t, b: t + LANGKAH });
  }
  return r.filter((x) => x.b - x.a >= 0.6).map((x) => {
    const a = Math.max(0, x.a - 0.1), b = Math.min(dur, x.b + 0.15);
    let e = 0, n = 0; for (let i = Math.floor(a / LANGKAH); i < b / LANGKAH && i < keras.length; i++) { e += keras[i]; n++; }
    return { a, b, e: e / Math.max(1, n) };
  }).reduce((o, x) => { const z = o[o.length - 1]; if (z && x.a < z.b) z.b = x.b; else o.push(x); return o; }, []);
}

// Memilih potongan dari semua bahan sampai kira-kira sepanjang `target` detik.
// gaya.maks: panjang potongan terlama, gaya.geser: pilihan potongan yang berbeda, gaya.urut: susunan, gaya.utuh: jangan memotong kalimat.
export async function rangkai(sumber, target, kabar, gaya = {}) {
  const semua = [];
  for (let i = 0; i < sumber.length; i++) {
    kabar?.(i / sumber.length, 'Mendengarkan klip ' + (i + 1) + ' dari ' + sumber.length);
    const s = sumber[i], b = bagianBicara(await kerasSuara(s), s.dur);
    const bicara = !!b?.length, mentah = bicara ? b : diam(s.dur, target / sumber.length), maks = gaya.utuh && bicara ? 1e9 : gaya.maks || 1e9;
    semua.push({ s, b: mentah.flatMap((x) => { const n = Math.ceil((x.b - x.a) / maks), l = (x.b - x.a) / n, sela = n > 1 ? gaya.sela || 0 : 0; return Array.from({ length: n }, (_, j) => ({ a: x.a + l * j, b: x.a + l * (j + 1) - sela, e: x.e || 1 })); }).map((x, j) => ({ ...x, e: x.e * ((j + (gaya.geser || 0)) % 3 ? 1 : 1.7) })) });
  }
  const ada = semua.map((x) => x.b.reduce((n, y) => n + y.b - y.a, 0));
  // bagi jatah rata, sisa jatah klip pendek dialihkan ke klip lain
  const jatah = ada.map(() => 0); let sisa = target, buka = ada.map((_, i) => i);
  while (sisa > 0.05 && buka.length) {
    const per = sisa / buka.length; sisa = 0;
    buka = buka.filter((i) => { const x = Math.min(per, ada[i] - jatah[i]); jatah[i] += x; sisa += per - x; return ada[i] - jatah[i] > 0.05; });
  }
  const klip = [];
  semua.forEach((x, i) => {
    let j = jatah[i]; const pilih = [];
    for (const y of [...x.b].sort((p, q) => (q.b - q.a) * (q.e || 1) - (p.b - p.a) * (p.e || 1))) {
      if (j < 1) break;
      const n = Math.min(j, y.b - y.a); if (n < 0.8) continue;
      pilih.push({ src: x.s.id, a: y.a, b: y.a + n }); j -= n;
    }
    klip.push(pilih.sort((p, q) => p.a - q.a).reduce((o, y) => { const z = o[o.length - 1]; if (z && y.a - z.b < 0.15 && y.a >= z.b - 0.01) z.b = y.b; else o.push(y); return o; }, []));
  });
  if (gaya.urut === 'selang') { const r = []; for (let i = 0; klip.some((x) => x[i]); i++) for (const x of klip) if (x[i]) r.push(x[i]); return r; }
  const r = klip.flat(); if (gaya.urut === 'akhir' && r.length > 2) r.unshift(r.pop()); return r;
}
function diam(dur, perlu = 15) { // tanpa bicara: ambil potongan pendek merata
  if (dur <= 3.5) return [{ a: 0, b: dur }];
  if (dur <= perlu) return [{ a: 0, b: dur }];
  const n = Math.max(1, Math.min(Math.floor(dur / 3), Math.ceil(perlu / 2.5) + 2)), r = [];
  for (let i = 0; i < n; i++) { const m = dur * (i + 0.5) / n; r.push({ a: Math.max(0, m - 1.25), b: Math.min(dur, m + 1.25), e: i % 2 ? 0.9 : 1 }); }
  return r;
}

/* ---------- waktu ---------- */
export const panjang = (k) => (k.b - k.a) / k.laju;
export const total = (S) => S.klip.reduce((n, k) => n + panjang(k), 0);
export function cari(S, t) {
  let mulai = 0;
  for (let i = 0; i < S.klip.length; i++) { const p = panjang(S.klip[i]); if (t < mulai + p || i === S.klip.length - 1) return { i, k: S.klip[i], mulai, x: jepit(t - mulai, 0, p), p }; mulai += p; }
  return null;
}

// Dua potongan yang sebenarnya bersambung (hasil "Bagi di sini") tidak perlu transisi.
export const nyambung = (S, i) => { const p = S.klip[i - 1], k = S.klip[i]; return !!p && p.src === k.src && Math.abs(k.a - p.b) < 0.06 && p.laju === k.laju && p.balik === k.balik; };
export const lamaTransisi = (S, i) => (i < 1 || i >= S.klip.length || S.transisi === 'potong' || nyambung(S, i) ? 0 : Math.min(0.4, panjang(S.klip[i]) / 2, panjang(S.klip[i - 1]) / 2));

/* ---------- gambar ---------- */
const kanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
export function pelukis(W, H) {
  const lapis = kanvas(W, H), lama = kanvas(W, H), kecil = kanvas(24, Math.round(24 * H / W));
  const L = lapis.getContext('2d'), P = lama.getContext('2d'), K = kecil.getContext('2d'); let ada = false;
  return {
    lompat() { ada = false; },
    // f: gambar klip sekarang; x: gambar klip sebelumnya yang masih bergerak selama transisi
    gambar(g, S, t, f, fw, fh, x) {
      const c = cari(S, t); if (!c) { g.fillStyle = '#000'; g.fillRect(0, 0, W, H); return; }
      if (f) { lukisKlip(L, K, kecil, W, H, S, c, f, fw, fh); ada = true; }
      if (!ada) return;
      const D = lamaTransisi(S, c.i), m = D && x ? jepit(c.x / D, 0, 1) : 1, e = m * m * (3 - 2 * m);
      g.globalAlpha = 1;
      if (m >= 1) g.drawImage(lapis, 0, 0);
      else {
        const k = S.klip[c.i - 1], p = panjang(k); lukisKlip(P, K, kecil, W, H, S, { i: c.i - 1, k, x: p + c.x, p }, x.f, x.w, x.h);
        const besar = (q, z) => g.drawImage(q, W * (1 - z) / 2, H * (1 - z) / 2, W * z, H * z);
        if (S.transisi === 'geser') { g.drawImage(lama, -W * e, 0); g.drawImage(lapis, W * (1 - e), 0); }
        else if (S.transisi === 'kilat') { g.drawImage(m < 0.5 ? lama : lapis, 0, 0); g.globalAlpha = 1 - Math.abs(2 * m - 1); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); }
        else if (S.transisi === 'zoom') { besar(lama, 1 + 0.25 * e); g.globalAlpha = e; besar(lapis, 1.25 - 0.25 * e); }
        else { g.drawImage(lama, 0, 0); g.globalAlpha = e; g.drawImage(lapis, 0, 0); }
        g.globalAlpha = 1;
      }
      tulisan(g, W, H, S, t);
    },
  };
}
function lukisKlip(g, K, kecil, W, H, S, c, f, fw, fh) {
  const p = c.x / c.p; let z = 1, dx = 0, dy = 0;
  if (S.efek === 'pelan') z = 1 + 0.1 * (c.i % 2 ? 1 - p : p) + 0.015;
  else if (S.efek === 'selang') z = c.i % 2 ? 1.22 : 1;
  else if (S.efek === 'hentak') z = 1 + 0.18 * Math.exp(-c.x * 7);
  else if (S.efek === 'goyang') { z = 1.06; dx = Math.sin(c.x * 9) * W * 0.008; dy = Math.cos(c.x * 7) * W * 0.008; }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  const penuh = Math.max(W / fw, H / fh), muat = Math.min(W / fw, H / fh);
  const taruh = (sk, ox, oy) => { const w = fw * sk, h = fh * sk; g.save(); g.translate(W / 2 + ox, H / 2 + oy); if (c.k.balik) g.scale(-1, 1); g.drawImage(f, -w / 2, -h / 2, w, h); g.restore(); };
  if (S.bingkai === 'penuh') {
    const sk = penuh * z, sx = Math.max(0, (fw * sk - W) / 2), sy = Math.max(0, (fh * sk - H) / 2);
    taruh(sk, (S.geserX || 0) * sx + dx, dy + 0 * sy);
  } else {
    if (S.bingkai === 'buram') {
      const a = Math.max(kecil.width / fw, kecil.height / fh);
      K.drawImage(f, (kecil.width - fw * a) / 2, (kecil.height - fh * a) / 2, fw * a, fh * a);
      g.imageSmoothingQuality = 'high'; g.drawImage(kecil, 0, 0, W, H); g.fillStyle = 'rgba(0,0,0,.25)';
    } else g.fillStyle = S.warnaLatar || '#1b1614';
    g.fillRect(0, 0, W, H); taruh(muat * z, dx, dy);
  }
  const warna = (mode, isi, kuat) => { g.globalCompositeOperation = mode; g.globalAlpha = kuat; g.fillStyle = isi; g.fillRect(0, 0, W, H); };
  const F = { hangat: [['soft-light', '#ff9a3c', 0.45]], sejuk: [['soft-light', '#3c8cff', 0.45]], pekat: [['saturation', '#ff0000', 0.09], ['soft-light', '#ffffff', 0.1]], lembut: [['screen', '#ffd9c8', 0.18]], klasik: [['saturation', '#808080', 0.55], ['multiply', '#f3dcb5', 0.45]], hitamputih: [['saturation', '#808080', 1]] }[S.warna] || [];
  F.forEach((x) => warna(...x));
  if (S.cerah > 0) warna('screen', '#ffffff', S.cerah / 100 * 0.35);
  if (S.cerah < 0) warna('multiply', '#000000', -S.cerah / 100 * 0.6);
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
}
function bungkus(g, teks, maks) {
  const r = [];
  for (const b of String(teks).split('\n')) { let s = ''; for (const k of b.split(/\s+/)) { const c = s ? s + ' ' + k : k; if (s && g.measureText(c).width > maks) { r.push(s); s = k; } else s = c; } r.push(s); }
  return r.filter(Boolean);
}
function kotak(g, x, y, w, h, r) { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); g.fill(); }
function blok(g, W, H, teks, o) {
  const u = o.ukuran * Math.min(W, H * 9 / 16 * (W > H ? 1.3 : 1)) / 1080;
  g.font = `800 ${u}px ${HURUF}`; g.textBaseline = 'middle'; g.textAlign = 'left'; g.lineJoin = 'round';
  const B = bungkus(g, teks, W * 0.84), lh = u * 1.34, y0 = jepit(H * o.y - B.length * lh / 2, u * 0.4, H - B.length * lh - u * 0.4);
  let n = 0;
  B.forEach((b, i) => {
    const w = g.measureText(b).width, x = (W - w) / 2, y = y0 + lh * (i + 0.5);
    if (o.latar) { g.fillStyle = o.latar; kotak(g, x - u * 0.36, y - lh / 2 - u * 0.03, w + u * 0.72, lh + u * 0.06, u * 0.28); }
  });
  B.forEach((b, i) => {
    let x = (W - g.measureText(b).width) / 2; const y = y0 + lh * (i + 0.5) + u * 0.03, spasi = g.measureText(' ').width;
    for (const k of b.split(' ')) {
      if (o.garis) { g.strokeStyle = o.garis; g.lineWidth = u * 0.2; g.strokeText(k, x, y); }
      g.fillStyle = o.sorot && n === o.kata ? o.sorot : o.isi; g.fillText(k, x, y); x += g.measureText(k).width + spasi; n++;
    }
  });
}
export const GAYA_SUB = {
  sorot: { isi: '#ffffff', garis: '#1b1614', sorot: '#ffd24a' }, kuning: { isi: '#1b1614', latar: '#ffd24a' },
  hitam: { isi: '#ffffff', latar: '#1b1614', sorot: '#ffd24a' }, polos: { isi: '#ffffff', garis: '#1b1614' },
};
export const GAYA_TEKS = { putih: { isi: '#1b1614', latar: '#ffffff' }, merah: { isi: '#ffffff', latar: '#c8330f' }, kuning: { isi: '#1b1614', latar: '#ffd24a' }, garis: { isi: '#ffffff', garis: '#1b1614' } };
function tulisan(g, W, H, S, t) {
  const T = total(S);
  for (const x of S.teks) { const b = x.akhir ? T : Math.min(T, x.b), a = x.akhir ? Math.max(0, T - x.lama) : x.a; if (x.isi.trim() && t >= a && t < b + 0.001) blok(g, W, H, x.isi, { ...GAYA_TEKS[x.gaya], ukuran: x.ukuran, y: x.y }); }
  if (S.subOn) { const s = S.sub.find((x) => t >= x.a && t < x.b); if (s && s.isi.trim()) { const n = s.isi.trim().split(/\s+/).length; blok(g, W, H, s.isi, { ...GAYA_SUB[S.subGaya], ukuran: S.subUkuran, y: S.subY, kata: Math.floor((t - s.a) / (s.b - s.a) * n) }); } }
}

// Gambar kecil untuk memilih video.
export async function sampul(S, sumber) {
  const [W, H] = RASIO[S.rasio], w = 240, h = Math.round(w * H / W), c = kanvas(w, h), k = S.klip[0], s = sumber.get(k.src), a = Math.max(0, await s.v.getFirstTimestamp());
  const f = await new CanvasSink(s.v, { width: Math.round(s.w * Math.max(w / s.w, h / s.h)), height: Math.round(s.h * Math.max(w / s.w, h / s.h)), fit: 'fill' }).getCanvas(Math.max(a, k.a + Math.min(0.5, panjang(k) / 2)));
  pelukis(w, h).gambar(c.getContext('2d'), S, Math.min(0.5, panjang(k) / 2), f.canvas, f.canvas.width, f.canvas.height); return c.toDataURL('image/jpeg', 0.8);
}

/* ---------- audio ---------- */
// Ubah kecepatan tanpa mengubah nada (WSOLA sederhana).
function renggang(buf, laju) {
  if (Math.abs(laju - 1) < 0.01) return buf;
  const sr = buf.sampleRate, N = Math.round(sr * 0.06), hop = N >> 1, cari = Math.round(sr * 0.012), n = Math.floor(buf.length / laju);
  const out = new AudioBuffer({ length: Math.max(1, n), sampleRate: sr, numberOfChannels: buf.numberOfChannels });
  const win = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)), D = buf.getChannelData(0), titik = [];
  let lalu = 0;
  for (let o = 0; o < n; o += hop) {
    const ideal = Math.round(o * laju); let baik = ideal, skor = -Infinity;
    if (o) for (let d = -cari; d <= cari; d += 4) { const p = ideal + d; if (p < 0) continue; let s = 0; for (let i = 0; i < hop; i += 8) s += (D[p + i] || 0) * (D[lalu + hop + i] || 0); if (s > skor) { skor = s; baik = p; } }
    titik.push([o, baik]); lalu = baik;
  }
  for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c), x = out.getChannelData(c); for (const [o, p] of titik) for (let i = 0; i < N && o + i < n; i++) x[o + i] += (d[p + i] || 0) * (o === 0 && i < hop ? 1 : win[i]); }
  return out;
}
// Menjadwalkan voice over dan musik; dipakai pratinjau dan ekspor.
export function jadwalSuara(ctx, tujuan, S, media, dari, mulai) {
  const T = total(S), hidup = [];
  const vo = S.vo && media.get(S.vo.id)?.buf, mus = S.musik && media.get(S.musik.id)?.buf;
  if (vo) {
    const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = vo; g.gain.value = S.vo.vol / 100;
    s.connect(g).connect(tujuan); const lewat = dari - S.vo.mulai;
    if (lewat < vo.duration) { s.start(mulai + Math.max(0, -lewat), Math.max(0, lewat)); hidup.push(s); }
  }
  if (mus) {
    const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = mus; s.loop = true; s.connect(g).connect(tujuan);
    const v = S.musik.vol / 100, kecil = S.musik.kecil ? 0.3 : 1, a = vo ? S.vo.mulai : 0, b = vo ? S.vo.mulai + vo.duration : 0;
    const nilai = (t) => v * (t > T - 0.8 ? Math.max(0, (T - t) / 0.8) : 1) * (vo && t >= a - 0.1 && t < b ? kecil : 1);
    g.gain.setValueAtTime(nilai(dari), mulai);
    for (const t of [a - 0.1, a + 0.15, b, b + 0.4, T - 0.8, T]) if (vo ? t > dari : t > dari && t >= T - 0.81) g.gain.linearRampToValueAtTime(t === b ? nilai(b - 0.01) : t === a - 0.1 ? nilai(a - 0.2) : nilai(t), mulai + t - dari);
    s.start(mulai, dari % mus.duration); hidup.push(s);
  }
  return hidup;
}
export async function campurAudio(S, sumber, media, kabar, tanpaMusik) {
  const T = total(S), ctx = new OfflineAudioContext(2, Math.ceil(T * HZ), HZ), batas = ctx.createDynamicsCompressor();
  batas.threshold.value = -3; batas.ratio.value = 12; batas.attack.value = 0.003; batas.connect(ctx.destination);
  let t = 0;
  for (let i = 0; i < S.klip.length; i++) {
    const k = S.klip[i], p = panjang(k), s = sumber.get(k.src);
    if (s.a && k.vol > 0) {
      const n = ctx.createBufferSource(), g = ctx.createGain(); n.buffer = renggang(await potongAudio(s.a, k.a, k.b), k.laju);
      const v = k.vol / 100; g.gain.setValueAtTime(0, t); const h = Math.min(0.05, p / 4), a = nyambung(S, i) ? 0.002 : h, z = i + 1 < S.klip.length && nyambung(S, i + 1) ? 0.002 : h; g.gain.linearRampToValueAtTime(v, t + a); g.gain.setValueAtTime(v, t + p - z); g.gain.linearRampToValueAtTime(0, t + p);
      n.connect(g).connect(batas); n.start(t); n.stop(t + p);
    }
    t += p; kabar?.((i + 1) / S.klip.length);
  }
  jadwalSuara(ctx, batas, tanpaMusik ? { ...S, musik: null } : S, media, 0, 0);
  return ctx.startRendering();
}
export function keWav(buf, hz = 16000, maks = 1e9) {
  const ras = buf.sampleRate / hz, n = Math.min(Math.floor(buf.length / ras), Math.floor(maks * hz)), ch = buf.numberOfChannels, D = Array.from({ length: ch }, (_, c) => buf.getChannelData(c));
  const d = new DataView(new ArrayBuffer(44 + n * 2)), tulis = (o, s) => [...s].forEach((x, i) => d.setUint8(o + i, x.charCodeAt(0)));
  tulis(0, 'RIFF'); d.setUint32(4, 36 + n * 2, true); tulis(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, hz, true); d.setUint32(28, hz * 2, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true); tulis(36, 'data'); d.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) { let s = 0, m = 0; for (let j = Math.floor(i * ras); j < (i + 1) * ras; j++) { for (const x of D) s += x[j] || 0; m++; } d.setInt16(44 + i * 2, jepit(s / m / ch, -1, 1) * 32767, true); }
  return new Blob([d], { type: 'audio/wav' });
}

/* ---------- ekspor ---------- */
export async function ekspor(S, sumber, media, { tinggi, kabar, batal }) {
  await document.fonts?.load(`800 40px ${HURUF}`).catch(() => {});
  let [W, H] = RASIO[S.rasio]; const sk = tinggi / 1080; W = Math.round(W * sk / 2) * 2; H = Math.round(H * sk / 2) * 2;
  const T = total(S), N = Math.max(1, Math.round(T * FPS)), bit = Math.round(W * H * FPS * 0.13);
  const vc = (await canEncodeVideo('avc', { width: W, height: H, bitrate: bit })) ? 'avc' : (await canEncodeVideo('vp9', { width: W, height: H, bitrate: bit })) ? 'vp9' : null;
  if (!vc) throw new Error('Browser ini belum bisa membuat video. Buka lewat Chrome, Edge, atau Safari versi terbaru.');
  if (!(await canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: HZ, bitrate: 160000 }))) { const m = await import('./aac.js'); m.registerAacEncoder(); }
  kabar(0, 'Menyiapkan suara');
  const audio = await campurAudio(S, sumber, media, (p) => { if (batal()) throw new Error('BATAL'); kabar(p * 0.1, 'Menyiapkan suara'); });
  const C = kanvas(W, H), g = C.getContext('2d', { alpha: false }), P = pelukis(W, H);
  const out = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const vs = new CanvasSource(C, { codec: vc, bitrate: bit, keyFrameInterval: 2 }), as = new AudioBufferSource({ codec: 'aac', bitrate: 160000 });
  out.addVideoTrack(vs, { frameRate: FPS }); out.addAudioTrack(as); await out.start();
  try {
    const potong = HZ; // suara dimasukkan per detik supaya gambar dan suara tersimpan berdampingan
    let n = 0, mulai = 0, ai = 0, ekor = null;
    const suara = async (sampai) => { while (ai < audio.length && ai / HZ < sampai) { const l = Math.min(potong, audio.length - ai), b = new AudioBuffer({ length: l, sampleRate: HZ, numberOfChannels: 2 }); for (let c = 0; c < 2; c++) b.copyToChannel(audio.getChannelData(c).subarray(ai, ai + l), c); await as.add(b); ai += l; } };
    for (let i = 0; i < S.klip.length; i++) {
      const k = S.klip[i], s = sumber.get(k.src), akhir = mulai + panjang(k), waktu = [], a0 = Math.max(0, await s.v.getFirstTimestamp());
      for (let m = n; m < N && (m / FPS < akhir - 1e-6 || i === S.klip.length - 1); m++) waktu.push(Math.min(a0 + s.dur, Math.max(a0, k.a + (m / FPS - mulai) * k.laju)));
      const D = lamaTransisi(S, i), utama = waktu.length, lanjut = Math.ceil(lamaTransisi(S, i + 1) * FPS) + 1;
      for (let m = 0; m < lanjut && i + 1 < S.klip.length; m++) waktu.push(Math.min(a0 + s.dur, a0 > k.b ? a0 : k.a + ((n + utama + m) / FPS - mulai) * k.laju));
      const kecil = Math.min(1, Math.max(W / s.w, H / s.h) * 1.25);
      const sink = new CanvasSink(s.v, { width: Math.max(2, Math.round(s.w * kecil)), height: Math.max(2, Math.round(s.h * kecil)), fit: 'fill', poolSize: 2 });
      const alir = sink.canvasesAtTimestamps(waktu)[Symbol.asyncIterator](); let akhirF = null, lamaF = null;
      for (let m = 0; m < utama; m++) {
        if (batal()) throw new Error('BATAL');
        const f = (await alir.next()).value; if (f) akhirF = f.canvas;
        if (ekor && n / FPS - mulai < D) { const x = (await ekor.next()).value; if (x) lamaF = x.canvas; } else if (ekor) { await ekor.return?.(); ekor = null; lamaF = null; }
        P.gambar(g, S, Math.min(n / FPS + 2e-6, T - 1e-4), akhirF, akhirF?.width, akhirF?.height, lamaF && { f: lamaF, w: lamaF.width, h: lamaF.height });
        await suara(n / FPS + 1); await vs.add(n / FPS, 1 / FPS); n++;
        if (n % 5 === 0) { kabar(0.1 + 0.88 * n / N, 'Membuat video'); await new Promise((r) => setTimeout(r)); }
      }
      await ekor?.return?.(); ekor = alir; mulai = akhir;
    }
    await ekor?.return?.(); await suara(Infinity); vs.close(); as.close(); kabar(0.99, 'Menyelesaikan'); await out.finalize();
    return { blob: new Blob([out.target.buffer], { type: 'video/mp4' }), W, H, T, vc };
  } catch (e) { await out.cancel().catch(() => {}); throw e; }
}
