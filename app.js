import * as M from './mesin.js';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const id = () => Math.random().toString(36).slice(2, 10), jepit = (x, a, b) => Math.min(b, Math.max(a, x));
const mm = (d) => Math.floor(d / 60) + ':' + String(Math.floor(d % 60 + 1e-6)).padStart(2, '0');
const ingat = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* tidak tersedia */ } } };

/* ---------- data ---------- */
const baru = () => ({ nama: '', detik: 30, benih: 0, caption: '', klip: [], rasio: '9:16', bingkai: 'penuh', geserX: 0, warnaLatar: '#1b1614', efek: 'pelan', transisi: 'potong', warna: 'asli', cerah: 0, teks: [], sub: [], subOn: true, subGaya: 'sorot', subUkuran: 62, subY: 0.74, vo: null, musik: null, naskah: '' });
let S = baru(), P = { nama: '', manfaat: '', gaya: 'Review jujur', target: 30 }, V = [], vi = 0; // V: tiga video hasil, S: video yang sedang dibuka
const sumber = new Map(), media = new Map(); // id -> video / {blob, buf, nama}
let lalu = [], depan = [], pilihan = null, alat = 'potong', T0 = 0, online = { drive: false, suara: false }, hasil = null;
let ctx, unduh = null; window.claude?.use?.('downloads').then((d) => { unduh = d; }, () => {});
const audio = () => { ctx ||= new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }); return ctx; };
function pesan(t, lama = 3800) { const p = $('#pesan'); p.textContent = t; p.hidden = false; clearTimeout(pesan.j); pesan.j = setTimeout(() => { p.hidden = true; }, lama); }
const salah = (e) => { console.error(e); return e?.message && !/^[A-Z][a-z]+Error/.test(e.message) ? e.message : 'Ada yang gagal. Coba lagi.'; };

let batal = false;
async function tunggu(judul, kerja) {
  batal = false; $('#tjudul').textContent = judul; $('#tinfo').textContent = ''; $('#tunggu i').style.width = 0; $('#tunggu').hidden = false; $('#tbatal').focus();
  try { return await kerja((p, t) => { if (batal) throw new Error('BATAL'); $('#tunggu i').style.width = Math.round(p * 100) + '%'; if (t) $('#tinfo').textContent = t + ', ' + Math.round(p * 100) + '%'; }); }
  catch (e) { if (e.message !== 'BATAL') pesan(salah(e), 7000); return null; } finally { $('#tunggu').hidden = true; }
}
$('#tbatal').onclick = () => { batal = true; $('#tinfo').textContent = 'Membatalkan'; };
function ubah(f) { lalu.push(JSON.stringify(S)); if (lalu.length > 80) lalu.shift(); depan = []; f(S); segar(); }
function segar(panel = true) { T0 = jepit(T0, 0, M.total(S)); hasil = null; if (!$('#editor').hidden) { garis(); if (panel) lukisPanel(); } lompat(); simpanNanti(); $('#urung').disabled = !lalu.length; $('#ulang').disabled = !depan.length; }
const mundur = (dari, ke) => { if (!dari.length) return; stop(); ke.push(JSON.stringify(S)); S = JSON.parse(dari.pop()); segar(); };
$('#urung').onclick = () => mundur(lalu, depan); $('#ulang').onclick = () => mundur(depan, lalu);

/* ---------- simpan di perangkat ---------- */
const db = new Promise((ok) => { try { const r = indexedDB.open('racikin', 1); r.onupgradeneeded = () => r.result.createObjectStore('p'); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); } catch { ok(null); } });
const toko = async (mode, f) => { const d = await db; if (!d) return null; return new Promise((ok) => { try { const t = d.transaction('p', mode), r = f(t.objectStore('p')); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => ok(null); } catch { ok(null); } }); };
let jamSimpan;
const simpanNanti = () => { clearTimeout(jamSimpan); jamSimpan = setTimeout(simpanSemua, 900); };
const sudah = new Set();
async function simpanSemua() {
  if (!S.klip.length) return;
  for (const [k, v] of [...sumber, ...media]) if (!sudah.has(k)) { sudah.add(k); await toko('readwrite', (s) => s.put({ blob: v.blob, nama: v.nama }, k)); }
  await toko('readwrite', (s) => s.put({ P, V: V.map((x, i) => (i === vi ? S : x)), vi, sumber: [...sumber.keys()], media: [...media.keys()] }, 'proyek'));
}
async function bukaLagi() {
  const d = await toko('readonly', (s) => s.get('proyek')); if (!d) return;
  await tunggu('Membuka editan', async (k) => {
    const n = d.sumber.length + d.media.length; let i = 0; sumber.clear(); media.clear();
    for (const x of d.sumber) { k(i++ / n, 'Membuka video'); const f = await toko('readonly', (s) => s.get(x)); if (!f) throw new Error('File videonya sudah tidak tersimpan di perangkat ini. Pilih ulang videonya.'); await pasang(f.blob, f.nama, x); }
    for (const x of d.media) { k(i++ / n, 'Membuka suara'); const f = await toko('readonly', (s) => s.get(x)); if (f) media.set(x, { ...f, buf: await M.bukaAudio(f.blob, audio()) }); }
    P = { ...P, ...d.P }; V = (d.V || [{ ...d.S, caption: d.caption || '' }]).map((x) => ({ ...baru(), ...x })); V.forEach((x) => { x.teks = x.teks.filter((t) => !(t.jenis === 'stiker' && t.isi === 'Cek keranjang kuning')); if (!x.vo && !x.sub.length && x.naskah) tanpaVO(x); }); vi = d.vi || 0; S = V[vi]; [...sumber.keys(), ...media.keys()].forEach((x) => sudah.add(x)); lalu = []; depan = []; isiForm(); ke(V.length > 1 ? 'pilihan' : 'editor');
  });
  if (!$('#pilihan').hidden) sampulSemua();
}

/* ---------- halaman ---------- */
function ke(h) { stop(); if (h !== 'editor') $('#panel').innerHTML = ''; if (h !== 'bahan') $('#vsetup').innerHTML = ''; (h === 'pilihan' ? $('#panggung') : $('#layar')).prepend(kv); for (const x of ['bahan', 'pilihan', 'editor', 'ekspor']) $('#' + x).hidden = x !== h; if (h === 'editor') { $('#judul').textContent = S.nama || P.nama || 'Video baru'; pilihan = S.klip.some((k) => k.id === pilihan) ? pilihan : S.klip[0]?.id; aturKanvas(); segar(); } if (h === 'bahan') { daftar(); lukisVsetup(); } if (h === 'pilihan') { lukisPilihan(); lompat(); } if (h === 'ekspor') halEkspor(); scrollTo(0, 0); }
const chips = (el, isi, kini, f) => { el.innerHTML = isi.map(([k, n]) => `<button type="button" data-k="${esc(k)}" aria-pressed="${k === kini}">${esc(n)}</button>`).join(''); el.onclick = (e) => { const b = e.target.closest('[data-k]'); if (!b) return; $$('button', el).forEach((x) => x.setAttribute('aria-pressed', x === b)); f(b.dataset.k); }; };
const GAYA = ['Review jujur', 'Unboxing', 'Demo produk', 'Masalah ke solusi', 'Tips singkat'];
function isiForm() { $('#pnama').value = P.nama; $('#pmanfaat').value = P.manfaat; chips($('#gaya'), GAYA.map((x) => [x, x]), P.gaya, (k) => { P.gaya = k; }); chips($('#target'), [['15', '15 detik'], ['30', '30 detik'], ['60', '60 detik'], ['0', 'Semua, buang jeda']], String(P.target), (k) => { P.target = +k; }); }
$('#pnama').oninput = (e) => { P.nama = e.target.value.trim(); }; $('#pmanfaat').oninput = (e) => { P.manfaat = e.target.value.trim(); };

/* ---------- bahan ---------- */
const muat = (p, t) => { $('#muat').hidden = p == null; if (p != null) { $('#muat i').style.width = p * 100 + '%'; $('#muat p').textContent = t; } };
const galat = (t) => { $('#bgalat').hidden = !t; $('#bgalat').textContent = t || ''; };
async function pasang(blob, nama, k = id()) {
  const s = await M.bukaVideo(blob), url = URL.createObjectURL(blob);
  const els = [0, 1].map(() => { const v = document.createElement('video'); v.playsInline = true; v.preload = 'auto'; v.src = url; v.style.cssText = 'position:fixed;width:2px;height:2px;left:0;bottom:0;opacity:.01;pointer-events:none'; v.setAttribute('aria-hidden', 'true'); document.body.append(v); return v; });
  sumber.set(k, { ...s, id: k, blob, nama, el: els[0], els });
}
let sibuk = false;
async function masuk(files) {
  if (!files.length || sibuk) return; sibuk = true; galat(''); const gagal = [];
  for (let i = 0; i < files.length; i++) { muat(i / files.length, 'Membaca ' + files[i].name); try { await pasang(files[i], files[i].name); } catch (e) { gagal.push(files[i].name + ': ' + salah(e)); } daftar(); }
  muat(null); sibuk = false; galat(gagal.join('\n')); tombolRacik();
}
const tombolRacik = () => { $('#racik').disabled = !sumber.size || sibuk; };
function daftar() {
  $('#daftar').innerHTML = [...sumber.values()].map((s, i) => `<div><img src="${s.gambar[1] || s.gambar[0] || ''}" alt=""><b>${mm(s.dur)}</b><button data-h="${s.id}" aria-label="Hapus ${esc(s.nama)}"><span>×</span></button><small>${i + 1}. ${esc(s.nama)}</small></div>`).join(''); tombolRacik();
}
$('#daftar').onclick = (e) => { const b = e.target.closest('[data-h]'); if (!b) return; const s = sumber.get(b.dataset.h); if (S.klip.some((k) => k.src === s.id) || V.some((x) => x.klip.some((k) => k.src === s.id))) { V = []; vi = 0; S = baru(); lalu = []; depan = []; } s.els.forEach((v) => v.remove()); URL.revokeObjectURL(s.el.src); sumber.delete(s.id); sudah.delete(s.id); toko('readwrite', (t) => t.delete(s.id)); daftar(); };
$('#pilih').onclick = () => $('#file').click(); $('#file').onchange = (e) => { const f = [...e.target.files]; e.target.value = ''; masuk(f); };
for (const n of ['dragover', 'dragleave', 'drop']) $('#jatuh').addEventListener(n, (e) => { e.preventDefault(); $('#jatuh').classList.toggle('atas', n === 'dragover'); if (n === 'drop') masuk([...e.dataTransfer.files]); });
$('#ambil').onclick = async () => {
  const t = $('#link').value.trim(); galat(''); if (!t) return $('#link').focus();
  if (!online.drive) return galat('Ambil dari Google Drive hanya jalan di versi online Racikin. Di sini, unduh dulu filenya lalu pilih dari perangkat.');
  if (/\/folders\//.test(t)) return galat('Itu link folder. Buka videonya di Drive, lalu salin link tiap file.');
  const ids = [...new Set([...t.matchAll(/(?:\/d\/|[?&]id=)([A-Za-z0-9_-]{20,100})/g)].map((x) => x[1]))]; if (!ids.length) return galat('Link Google Drive itu tidak dikenali.');
  if (sibuk) return; sibuk = true; tombolRacik(); const files = [];
  try {
    for (const x of ids) {
      muat(0, 'Menghubungi Google Drive'); const r = await fetch('/api/drive?id=' + x); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).galat || 'Google Drive tidak menjawab. Coba lagi.');
      const u = +r.headers.get('x-ukuran') || 0, n = decodeURIComponent(r.headers.get('x-nama') || 'Video dari Drive'), bag = []; let dapat = 0;
      for (const b = r.body.getReader(); ;) { const { done, value } = await b.read(); if (done) break; bag.push(value); dapat += value.length; muat(u ? dapat / u : 0.5, `Mengunduh ${n}, ${(dapat / 1e6).toFixed(0)} MB`); }
      files.push(new File(bag, n, { type: r.headers.get('content-type') }));
    }
    $('#link').value = '';
  } catch (e) { galat(salah(e)); }
  sibuk = false; muat(null); await masuk(files); tombolRacik();
};

/* ---------- edit otomatis ---------- */
const poin = () => P.manfaat.split(/[,\n;]+/).map((x) => x.trim()).filter(Boolean), nm = () => P.nama || 'produk ini';
const HOOK = () => { const n = nm(), a = poin()[0]; return { 'Review jujur': [`${n}, beneran bagus?`, `Jujur soal ${n}`, 'Jangan beli dulu sebelum nonton'], Unboxing: [`Paket ${n} datang!`, `Buka bareng ${n}`, 'Isinya apa saja?'], 'Demo produk': [a ? `Lihat sendiri: ${a}` : `Lihat cara kerja ${n}`, `Aku tes ${n}`, 'Tonton sampai akhir'], 'Masalah ke solusi': ['Pernah ngalamin ini?', `Untung ketemu ${n}`, 'Akhirnya ada solusinya'], 'Tips singkat': [`Cara pilih ${n}`, 'Simpan dulu video ini', `Tips pakai ${n}`] }[P.gaya]; };
// Tiga pilihan naskah dan caption dengan sudut berbeda. `benih` mengganti susunan kalimatnya.
const NADA3 = ['Santai', 'Bikin penasaran', 'Langsung jualan'];
function pilihan3(detik = S.detik, benih = S.benih) {
  const n = nm(), N = n[0].toUpperCase() + n.slice(1), m = poin(), ambil = (a, geser = 0) => a[(benih + geser) % a.length];
  const gaya = { 'Review jujur': [`Aku mau jujur soal ${n}.`, `Aku mau cerita soal ${n}, apa adanya.`, `Review singkat ${n}, ya.`], Unboxing: [`Paket ${n} sudah datang, kita buka bareng, ya.`, `Yuk lihat isi paket ${n}.`, `Waktunya buka paket ${n}.`], 'Demo produk': [`Aku tunjukin langsung cara pakai ${n}.`, `Ini ${n}, kita lihat cara kerjanya.`, `Kita coba ${n} bareng, ya.`], 'Masalah ke solusi': [`Kalau kamu sering kerepotan, coba lihat ${n}.`, `Lagi cari yang lebih praktis? Ini ${n}.`, `Ada cara yang lebih gampang, pakai ${n}.`], 'Tips singkat': [`Sebelum beli ${n}, perhatikan ini dulu.`, `Simpan video ini kalau kamu lagi cari ${n}.`, `Ini yang perlu dicek sebelum beli ${n}.`] }[P.gaya];
  const sambung = [['Yang pertama, ', 'Terus, ', 'Dan yang aku suka, '], ['Ternyata ', 'Bukan cuma itu, ', 'Yang paling menarik, '], ['', '', '']];
  const buka = [ambil(gaya), ambil([`Jangan beli ${n} dulu sebelum nonton ini.`, `Ada yang perlu kamu tahu soal ${n}.`, `Kenapa aku pilih ${n}?`]), ambil([`Lagi cari ${n}? Cek yang ini.`, `${N}, langsung aku spill.`, `Ini dia ${n} yang kamu cari.`])];
  const tutup = [ambil(['Kalau cocok, cek keranjang kuning, ya.', 'Linknya ada di keranjang kuning, ya.', 'Yang mau, cek keranjang kuning, ya.']), ambil(['Penasaran? Lihat detailnya di keranjang kuning.', 'Detailnya ada di keranjang kuning.', 'Lihat sendiri di keranjang kuning, ya.']), ambil(['Cek keranjang kuning sekarang.', 'Langsung cek keranjang kuning, ya.', 'Klik keranjang kuning, ya.'])];
  const tag = ['#' + ((P.nama || 'rekomendasi').toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 24) || 'rekomendasi'), '#affiliate', ambil(['#racunbelanja', '#rekomendasiproduk'])].join(' ');
  // kalimat netral supaya panjang naskah mengikuti durasi video
  const isian = ['Aku lihatin dari dekat, ya.', 'Perhatikan bagian yang ini.', 'Pastikan ukuran dan variannya sesuai kebutuhan kamu.', 'Kalau masih ragu, baca dulu ulasan pembelinya.', 'Simpan dulu videonya biar tidak lupa.', 'Kalau ada yang mau ditanyakan, tulis di komentar, ya.', 'Bandingkan dulu dengan yang biasa kamu pakai.', 'Lihat juga dari sisi yang lain.', 'Cek deskripsi produknya sampai habis.', 'Bagikan ke temanmu yang lagi cari juga.'];
  return NADA3.map((nama, k) => {
    const isi = m.length ? m.map((x, i) => { const a = sambung[k][Math.min(i, 2)] + x; return a[0].toUpperCase() + a.slice(1) + '.'; }) : [['Lihat dulu detailnya di video ini, biar tidak salah pilih.'], ['Tonton sampai habis, ya.'], ['Detailnya bisa kamu lihat di video ini.']][k];
    const r = [buka[k]]; for (const x of isi) if (r.length < 2 || (r.join(' ').length + x.length + tutup[k].length) / 14 <= detik) r.push(x);
    for (let i = 0; i < isian.length; i++) { const x = isian[(i + benih * 3 + k * 4) % isian.length]; if ((r.join(' ').length + x.length + tutup[k].length) / 14 <= detik * 0.92) r.push(x); }
    const cap = [buka[k], k === 2 && m.length ? m.map((x) => '✓ ' + x).join('\n') : isi.join(' '), tutup[k]].join('\n');
    return { nama, naskah: r.concat(tutup[k]).join('\n'), caption: cap + '\n\n' + tag };
  });
}
const kartu3 = (jenis) => `<div class="tiga">${pilihan3().map((x, i) => `<div class="${x[jenis] === S[jenis] ? 'on' : ''}"><button data-p3="${i}" aria-pressed="${x[jenis] === S[jenis]}"><b>${x.nama}</b>${esc(x[jenis])}</button></div>`).join('')}</div>`;
// Caption dibacakan tanpa tagar, tautan, dan simbol.
const untukSuara = (t) => t.replace(/https?:\/\/\S+|[#@][\p{L}\p{N}_]+/gu, '').replace(/[\p{Extended_Pictographic}✓\uFE0F]/gu, '').split('\n').map((x) => x.trim()).filter(Boolean).map((x) => x[0].toUpperCase() + x.slice(1) + (/[.!?,]$/.test(x) ? '' : '.')).join('\n');
const suaraSiap = () => online.suara && daftarAI.length > 0;
const simpanan = new Map(); // suara yang sudah dibuat, supaya kuota tidak terpakai dua kali
async function ambilSuara(teks) {
  const semua = [...suaraku, ...daftarAI], v = semua.find((x) => x.id === suaraPilih) || semua[0], t = untukSuara(teks).slice(0, 2500), kunci = [v.id, nada, t].join('|');
  if (simpanan.has(kunci)) return simpanan.get(kunci);
  const n = { tenang: [0.75, 0], santai: [0.5, 0.2], semangat: [0.3, 0.55] }[nada], d = await api('bicara', { id: v.id, tiket: v.tiket, teks: t, stabil: n[0], gaya: n[1] });
  const k = await simpanMedia(new Blob([Uint8Array.from(atob(d.audio), (c) => c.charCodeAt(0))], { type: 'audio/mpeg' }), 'Suara ' + v.nama), r = { k, huruf: d.huruf.length ? d : null }; simpanan.set(kunci, r); return r;
}
function isiVO(s, k, huruf, ai) { const v = media.get(k).buf.duration; s.vo = { id: k, mulai: 0, vol: 100, ai: !!ai }; s.klip.forEach((c) => { c.vol = 0; }); s.sub = huruf ? subHuruf(huruf) : subNaskah(untukSuara(s.naskah), 0, v); const T = M.total(s); if (v + 0.4 > T) paskan(s, v + 0.5); else if (T - v > 4) paskan(s, v + 3); }
function tanpaVO(s) { if (s.vo?.ai) s.vo = null; if (s.vo) return; s.klip.forEach((c) => { c.vol = c.vol || 100; }); s.sub = subNaskah(untukSuara(s.naskah), 0, M.total(s)); }
// Satu pilihan naskah mengisi naskah, caption, subtitle, dan suara sekaligus.
async function pakaiNaskah(i) {
  const x = pilihan3()[i]; stop(); let v = null;
  if (suaraSiap()) { v = await tunggu('Membuat suara', async (k) => { k(0.4, 'Membacakan naskah'); return ambilSuara(x.naskah); }); if (!v) return; }
  ubah((s) => { s.naskah = x.naskah; s.caption = x.caption; v ? isiVO(s, v.k, v.huruf, true) : tanpaVO(s); }); paksaPanel(); if (!$('#pilihan').hidden) { lukisPilihan(); lompat(); }
  pesan(v ? 'Naskah, caption, dan suaranya sudah diganti' : 'Naskah dan caption sudah diganti');
}
async function suaraOtomatis() { if (!untukSuara(S.naskah)) throw new Error('Naskahnya masih kosong.'); const v = await ambilSuara(S.naskah); stop(); ubah((s) => { if (!pilihan3().some((x) => x.naskah === s.naskah)) s.caption = s.naskah.trim() + '\n\n' + pilihan3()[0].caption.split('\n').pop(); isiVO(s, v.k, v.huruf, true); }); pesan('Voice over jadi, caption mengikuti naskahnya'); }
const kl = (x) => ({ id: id(), laju: 1, vol: 100, balik: false, ...x });
const teksBaru = (x) => ({ id: id(), isi: '', gaya: 'putih', ukuran: 76, y: 0.16, a: 0, b: 3, akhir: false, lama: 4, ...x });
const TEMPLATE = [
  { nama: 'Runtut', ket: 'Urut seperti rekaman', potong: { maks: 6, geser: 0 }, S: { efek: 'pelan', transisi: 'pudar', subGaya: 'sorot' }, hook: { gaya: 'putih' } },
  { nama: 'Cepat', ket: 'Potongan pendek', potong: { maks: 3, sela: 0.5, geser: 1, urut: 'selang' }, S: { efek: 'pelan', transisi: 'zoom', subGaya: 'kuning', warna: 'pekat' }, hook: { gaya: 'kuning', ukuran: 88 } },
  { nama: 'Hasil dulu', ket: 'Bagian akhir di depan', potong: { maks: 4, sela: 0.3, geser: 2, urut: 'akhir' }, S: { efek: 'pelan', transisi: 'pudar', subGaya: 'hitam', warna: 'hangat' }, hook: { gaya: 'merah' } },
];
$('#racik').onclick = async () => {
  audio().resume?.(); let gagalSuara = '';
  const r = await tunggu('Membuat 3 video', async (k) => {
    const bahan = [...sumber.values()], jadi = []; for (const [i, s] of bahan.entries()) { k(i / bahan.length * 0.5, 'Mendengarkan video ' + (i + 1)); await M.kerasSuara(s); }
    const semua = P.target || Math.min(180, bahan.reduce((n, s) => n + s.dur, 0));
    for (const [i, t] of TEMPLATE.entries()) {
      const B = { ...baru(), ...t.S, nama: t.nama, benih: i }; B.klip = (await M.rangkai(bahan, semua, null, { ...t.potong, utuh: i === 0 && !suaraSiap() })).map(kl); if (!B.klip.length) throw new Error('Tidak ada bagian video yang cukup panjang. Tambah videonya dulu.');
      const T = M.total(B), h = HOOK(); B.detik = Math.round(T); const n = pilihan3(B.detik, i)[i]; B.naskah = n.naskah; B.caption = n.caption;
      B.teks = [teksBaru({ jenis: 'hook', isi: h[i % h.length].replace(/^./, (c) => c.toUpperCase()), b: Math.min(3, T), ...t.hook })];
      tanpaVO(B); k(0.55 + i * 0.15, suaraSiap() ? 'Membuat suara ' + (i + 1) + ' dari 3' : 'Memotong video ' + (i + 1));
      if (suaraSiap() && !gagalSuara) try { const v = await ambilSuara(B.naskah); isiVO(B, v.k, v.huruf, true); } catch (e) { gagalSuara = salah(e); }
      jadi.push(B);
    }
    return jadi;
  });
  if (!r) return; V = r; vi = 0; S = V[0]; lalu = []; depan = []; T0 = 0; hasil = null; pilihan = null; ke('pilihan'); simpanNanti(); await sampulSemua(); if (gagalSuara) pesan('Videonya jadi, tapi suaranya belum: ' + gagalSuara, 8000);
};
/* ---------- pilih dari 3 video ---------- */
const sampulV = [];
async function sampulSemua() { for (let i = 0; i < V.length; i++) { const s = i === vi ? S : V[i], f = await M.sampul(s, sumber).catch(() => null); if (f) { sampulV[i] = f; const x = $(`#tigavideo [data-vi="${i}"] img`); if (x) x.src = f; } } }
function bukaVideo3(i) { if (i === vi) return; stop(); V[vi] = S; vi = i; S = V[i]; lalu = []; depan = []; T0 = 0; hasil = null; pilihan = null; lukis = null; lukisPilihan(); lompat(); simpanNanti(); }
function lukisPilihan() {
  V[vi] = S;
  $('#tigavideo').innerHTML = V.map((s, i) => `<button data-vi="${i}" aria-pressed="${i === vi}"><img alt="" src="${sampulV[i] || 'data:image/gif;base64,R0lGODlhAQABAAAAACw='}"><b>${esc(s.nama)}</b><span>${mm(M.total(s))}, ${s.klip.length} potongan</span></button>`).join('');
  $('#pnaskah').innerHTML = kartu3('naskah'); $('#psuara').textContent = S.vo ? (media.get(S.vo.id)?.nama || 'Voice over') + ' sudah terpasang' : suaraSiap() ? 'Ketuk naskah untuk membuat suaranya' : 'Belum ada voice over'; $('#prekam').hidden = !!S.vo || suaraSiap(); ikon();
}
$('#tigavideo').onclick = (e) => { const b = e.target.closest('[data-vi]'); if (b) bukaVideo3(+b.dataset.vi); };
$('#pnaskah').onclick = (e) => { const b = e.target.closest('[data-p3]'); if (b) pakaiNaskah(+b.dataset.p3); };
$('#plain').onclick = () => { S.benih += 3; S.benih++; lukisPilihan(); simpanNanti(); };
$('#prekam').onclick = () => { alat = 'suara'; modeVO = 'rekam'; alatan(); ke('editor'); $('#rek')?.scrollIntoView({ block: 'center' }); };
$('#pmain').onclick = () => mainkan();

/* ---------- pratinjau ---------- */
const kv = $('#kanvas'), g = kv.getContext('2d', { alpha: false }); let lukis;
function aturKanvas() { const [w, h] = M.RASIO[S.rasio], k = 720 / Math.max(w, h) * (w > h ? 1.2 : 1.35); if (kv.width !== Math.round(w * k) || kv.height !== Math.round(h * k) || !lukis) { kv.width = Math.round(w * k); kv.height = Math.round(h * k); lukis = M.pelukis(kv.width, kv.height); } }
let jalan = false, hidup = [], c0 = 0, tahan = false, raf = 0, simpulan = new WeakMap(), putaran = 0;
const gambar = (t) => { const c = M.cari(S, t), v = c && sumber.get(c.k.src)?.el; lukis.gambar(g, S, t, v && v.readyState >= 2 ? v : null, v?.videoWidth, v?.videoHeight); jarum(); };
function kenop(v) { let n = simpulan.get(v); if (!n) { const a = audio(), x = a.createMediaElementSource(v); n = a.createGain(); x.connect(n).connect(a.destination); simpulan.set(v, n); } return n.gain; }
const semuaEl = () => [...sumber.values()].flatMap((s) => s.els);
const seek = (v, t) => new Promise((ok) => { if (Math.abs(v.currentTime - t) < 0.02 && v.readyState >= 2) return ok(); let j; const f = () => { clearTimeout(j); v.removeEventListener('seeked', f); ok(); }; v.addEventListener('seeked', f); j = setTimeout(f, 2500); v.currentTime = t; });
let antre = 0;
async function lompat() { // gambar diam di T0
  if (jalan || ($('#editor').hidden && $('#pilihan').hidden) || !S.klip.length) return; aturKanvas(); const n = ++antre, c = M.cari(S, T0), s = sumber.get(c.k.src); jarum();
  await seek(s.el, jepit(c.k.a + c.x * c.k.laju, 0, s.dur)); if (n !== antre || jalan) return; lukis.lompat(); gambar(T0);
}
function stop() { if (!jalan) return; jalan = false; putaran++; cancelAnimationFrame(raf); hidup.forEach((x) => { try { x.stop(); } catch { /* sudah berhenti */ } }); hidup = []; semuaEl().forEach((v) => v.pause()); ikon(); }
function ikon() { $('#main path').setAttribute('d', jalan ? 'M6 5h4v14H6zM14 5h4v14h-4z' : 'M7 4l13 8-13 8z'); $('#main').setAttribute('aria-label', jalan ? 'Jeda' : 'Putar'); $('#pmain').classList.toggle('jalan', jalan); $('#pmain').setAttribute('aria-label', jalan ? 'Jeda' : 'Putar'); }
const ANCANG = 0.12; // klip berikutnya sudah berjalan sesaat sebelum gilirannya, jadi sambungannya tidak tersendat
async function mainkan() {
  if (jalan) return stop(); if (!S.klip.length) return; const a = audio(), T = M.total(S); if (T0 >= T - 0.05) T0 = 0;
  for (const v of semuaEl()) { kenop(v).value = 0; v.muted = false; v.play().then(() => { if (!pakai.has(v)) v.pause(); }, () => {}); } // membuka izin putar di iPhone
  const pakai = new Set(); await a.resume(); jalan = true; const putar = ++putaran; ikon(); lukis.lompat();
  const mulai = T0, akhirEl = new Map(); let dasar = T0, kini = null, lama = null, nanti = null, mulaiSuara = true; tahan = true;
  const naik = (v, x, d = 0.05) => { const g = kenop(v), t = a.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(x, t + d); };
  const lepas = (o) => { if (!o) return; o.v.pause(); pakai.delete(o.v); };
  const pilihEl = (i, hindar) => { const s = sumber.get(S.klip[i].src), n = hindar && s.els.includes(hindar) ? 1 - s.els.indexOf(hindar) : akhirEl.get(s.id) ? 0 : 1; akhirEl.set(s.id, n); return s.els[n]; };
  const masukKlip = async (c) => { // mulai atau kejar posisi: suara ditahan sampai gambarnya siap
    tahan = true; lepas(lama); lepas(nanti); lama = nanti = null; const v = kini && kini.i === c.i ? kini.v : pilihEl(c.i); if (kini && kini.v !== v) lepas(kini); kini = { i: c.i, v }; pakai.add(v);
    v.playbackRate = c.k.laju; v.preservesPitch = true; await a.suspend(); await seek(v, c.k.a + c.x * c.k.laju); if (putar !== putaran) return;
    await v.play().catch(() => {}); if (putar !== putaran) return; await a.resume(); naik(v, c.k.vol / 100);
    if (mulaiSuara) { mulaiSuara = false; c0 = a.currentTime + 0.03; dasar = mulai; hidup.push(...M.jadwalSuara(a, a.destination, S, media, mulai, c0)); } tahan = false;
  };
  const siapkan = async (i) => { const k = S.klip[i], v = pilihEl(i, kini.v), o = nanti = { i, v, siap: false, main: false }; pakai.add(v); v.pause(); kenop(v).value = 0; v.playbackRate = k.laju; v.preservesPitch = true; await seek(v, Math.max(0, k.a - ANCANG * k.laju)); o.siap = true; o.ancang = Math.min(ANCANG, k.a / k.laju); };
  const detak = () => {
    if (putar !== putaran) return; raf = requestAnimationFrame(detak); if (tahan) { if (kini) return; } else T0 = Math.max(mulai, dasar + a.currentTime - c0);
    if (T0 >= T) { T0 = T; stop(); jarum(); return; }
    const c = M.cari(S, T0); if (!kini) { masukKlip(c); return; }
    if (c.i === kini.i + 1 && M.nyambung(S, c.i)) { lepas(nanti); nanti = null; kini.i = c.i; naik(kini.v, c.k.vol / 100); }
    else if (c.i === kini.i + 1 && nanti?.main && nanti.v.readyState >= 2) { lepas(lama); lama = kini; kini = nanti; nanti = null; naik(lama.v, 0); naik(kini.v, c.k.vol / 100); }
    else if (c.i !== kini.i) { masukKlip(c); return; }
    const D = M.lamaTransisi(S, c.i); if (lama && c.x >= Math.max(D, 0.08)) { lepas(lama); lama = null; }
    const b = c.i + 1; if (!nanti && b < S.klip.length && !M.nyambung(S, b) && !(lama && sumber.get(S.klip[b].src).els.includes(lama.v))) siapkan(b);
    if (nanti?.siap && !nanti.main && c.p - c.x <= nanti.ancang + 0.02) { nanti.main = true; nanti.v.play().catch(() => {}); }
    const v = kini.v, beda = v.currentTime - (c.k.a + c.x * c.k.laju);
    if (Math.abs(beda) > 0.45 && !v.ended) { masukKlip(c); return; }
    v.playbackRate = Math.abs(beda) > 0.04 ? jepit(c.k.laju * (1 - beda * 0.6), 0.25, 4) : c.k.laju; // geser pelan, bukan melompat
    lukis.gambar(g, S, T0, v.readyState >= 2 ? v : null, v.videoWidth, v.videoHeight, lama && { f: lama.v, w: lama.v.videoWidth, h: lama.v.videoHeight }); jarum();
  };
  detak();
}
$('#main').onclick = mainkan;
document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
addEventListener('keydown', (e) => { if ($('#editor').hidden || !$('#tunggu').hidden || /INPUT|TEXTAREA|BUTTON/.test(e.target.tagName)) return; if (e.code === 'Space') { e.preventDefault(); mainkan(); } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { stop(); T0 = jepit(T0 + (e.key === 'ArrowLeft' ? -0.1 : 0.1), 0, M.total(S)); lompat(); } else if (e.key === 'Delete' || e.key === 'Backspace') hapusKlip(); else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') (e.shiftKey ? $('#ulang') : $('#urung')).click(); });

/* ---------- garis waktu ---------- */
let px = 20;
function garis() {
  const T = M.total(S), lebar = $('#garis').clientWidth - 32; px = Math.max(lebar / Math.max(T, 1), Math.min(26, 34 / Math.min(...S.klip.map(M.panjang), 9))); $('#rel').style.width = Math.max(lebar, T * px) + 'px';
  $('.kl').innerHTML = S.klip.map((k, i) => { const s = sumber.get(k.src), f = s.gambar[jepit(Math.floor((k.a + k.b) / 2 / s.dur * s.gambar.length), 0, s.gambar.length - 1)]; return `<button data-k="${k.id}" aria-pressed="${k.id === pilihan}" aria-label="Klip ${i + 1}, ${M.panjang(k).toFixed(1)} detik" style="width:${M.panjang(k) * px}px;background-image:url(${f})"></button>`; }).join('');
  const isi = (a, b, w, t) => `<i style="left:${a * px}px;width:${Math.max(2, (b - a) * px)}px;background:${w}">${esc(t)}</i>`;
  $('#tteks').innerHTML = (S.subOn ? S.sub.map((x) => isi(x.a, Math.min(T, x.b), '#ffd24a', x.isi)) : []).join('') || S.teks.map((x) => x.akhir ? isi(Math.max(0, T - x.lama), T, '#ffd24a', x.isi) : isi(x.a, Math.min(T, x.b), '#ffd24a', x.isi)).join('');
  const vo = S.vo && media.get(S.vo.id)?.buf; $('#tvo').innerHTML = vo ? isi(S.vo.mulai, Math.min(T, S.vo.mulai + vo.duration), '#b9d6e6', 'Voice over') : ''; $('#tmus').innerHTML = S.musik ? isi(0, T, '#f4a998', media.get(S.musik.id)?.nama || 'Musik') : '';
  $('#tvo').hidden = !vo; $('#tmus').hidden = !S.musik; jarum();
}
function jarum() { $('#pjam').textContent = mm(T0) + ' / ' + mm(M.total(S)); $('#jarum').style.left = T0 * px + 'px'; $('#jam').textContent = mm(T0) + ' / ' + mm(M.total(S)); if (jalan) { const e = $('#garis'), x = T0 * px; if (x < e.scrollLeft || x > e.scrollLeft + e.clientWidth - 60) e.scrollLeft = x - 40; } }
$('#rel').onclick = (e) => { stop(); const b = e.target.closest('[data-k]'); if (e.detail) T0 = jepit((e.clientX - $('#rel').getBoundingClientRect().left) / px, 0, M.total(S)); if (b) { pilihan = b.dataset.k; if (alat !== 'potong') { alat = 'potong'; alatan(); } garis(); lukisPanel(); } lompat(); };
const ik = () => S.klip.findIndex((k) => k.id === pilihan);
function bagi() { const c = M.cari(S, T0); if (!c || c.x < 0.2 || c.p - c.x < 0.2) return pesan('Geser garis waktunya agak ke tengah klip dulu.'); stop(); ubah((s) => { const t = c.k.a + c.x * c.k.laju, n = kl({ ...c.k, id: id(), a: t }); s.klip[c.i] = { ...c.k, b: t }; s.klip.splice(c.i + 1, 0, n); pilihan = n.id; }); }
$('#bagi').onclick = bagi;
function hapusKlip() { const i = ik(); if (i < 0) return; if (S.klip.length < 2) return pesan('Video butuh minimal satu klip.'); stop(); ubah((s) => { s.klip.splice(i, 1); pilihan = s.klip[Math.min(i, s.klip.length - 1)].id; }); }

/* ---------- panel ---------- */
const ALAT = [['potong', 'Potong', 'M9 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM8.500 8L20 18M8.500 16L20 6'], ['suara', 'Voice over', 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3'], ['sub', 'Subtitle', 'M3 6h18v12H3zM7 14h5M15 14h2M7 10.500h2M12 10.500h5'], ['teks', 'Teks', 'M5 7V5h14v2M12 5v14M9 19h6'], ['musik', 'Musik', 'M9 18V6l10-2v12M9 18a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0zM19 16a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0z'], ['gerak', 'Gerak', 'M12 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2z'], ['warna', 'Warna', 'M14 9A5 5 0 1 1 4 9a5 5 0 0 1 10 0zM20 15a5 5 0 1 1-10 0 5 5 0 0 1 10 0z'], ['ukuran', 'Ukuran', 'M4 9V4h5M20 15v5h-5M4 15v5h5M20 9V4h-5']];
function alatan() { $('#alat').innerHTML = ALAT.map(([k, n, d]) => `<button class="al" data-a="${k}" aria-pressed="${k === alat}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>${n}</button>`).join(''); }
$('#alat').onclick = (e) => { const b = e.target.closest('[data-a]'); if (b) { alat = b.dataset.a; alatan(); lukisPanel(); $('#panel').scrollTop = 0; } };
const ch = (n, isi, kini) => `<div class="chips" data-c="${n}">${isi.map(([k, t]) => `<button data-k="${k}" aria-pressed="${k === String(kini)}">${t}</button>`).join('')}</div>`;
const rg = (n, t, a, b, l, v, f = (x) => x) => `<label class="r">${t}<input type="range" data-r="${n}" min="${a}" max="${b}" step="${l}" value="${v}"><output>${f(v)}</output></label>`;
const ck = (n, t, v) => `<label class="c"><input type="checkbox" data-t="${n}"${v ? ' checked' : ''}>${t}</label>`;
const dtk = (x) => (+x).toFixed(1).replace('.', ',') + ' dtk', persen = (x) => Math.round(x) + '%';
let modeVO = 'rekam', suaraku = [], daftarAI = [], suaraPilih = ingat.get('rk-suara') || '', contoh = null, kode = ingat.get('rk-kode') || '', rekam = null, galatVO = '';
try { suaraku = JSON.parse(ingat.get('rk-suaraku') || '[]'); } catch { suaraku = []; }
const PANEL = {
  potong() { const k = S.klip[ik()]; if (!k) return '<p class="mute">Ketuk klip di garis waktu untuk mengeditnya.</p>'; const s = sumber.get(k.src); return `<h2>Klip ${ik() + 1} dari ${S.klip.length}</h2><div class="chips"><button data-x="hapus">Hapus</button><button data-x="ganda">Gandakan</button><button data-x="kiri">Geser ke kiri</button><button data-x="kanan">Geser ke kanan</button><button data-x="balik" aria-pressed="${k.balik}">Cerminkan</button></div>${rg('k.a', 'Mulai', 0, s.dur.toFixed(2), 0.05, k.a, dtk)}${rg('k.b', 'Selesai', 0, s.dur.toFixed(2), 0.05, k.b, dtk)}${rg('k.laju', 'Kecepatan', 0.5, 2, 0.05, k.laju, (x) => (+x).toFixed(2).replace('.', ',') + 'x')}${rg('k.vol', 'Suara asli', 0, 150, 5, k.vol, persen)}<div class="chips"><button data-x="samavol">Samakan suara semua klip</button><button data-x="jeda">Buang jeda di klip ini</button><button data-x="tambah">Tambah video</button></div>`; },
  suara() {
    const vo = S.vo && media.get(S.vo.id), isi = { ai: suaraAI, rekam: suaraRekam, file: () => '<button class="btn big" data-x="pilihvo">Pilih file suara</button><p class="mute">MP3, WAV, M4A, atau ambil suaranya dari file video.</p>' }[modeVO]();
    return `${vo ? `<fieldset><legend>Voice over terpasang</legend>${rg('vo.mulai', 'Mulai', 0, Math.max(1, M.total(S)).toFixed(1), 0.1, S.vo.mulai, dtk)}${rg('vo.vol', 'Volume', 0, 200, 5, S.vo.vol, persen)}<div class="chips"><button data-x="pasdurasi">Samakan panjang video</button><button data-x="bisu">Matikan suara asli</button><button data-x="hapusvo">Hapus</button></div></fieldset>` : ''}<h2>Pilih naskah</h2>${kartu3('naskah')}<label class="f" for="naskah">Atau tulis sendiri<textarea id="naskah" rows="5" maxlength="2500">${esc(S.naskah)}</textarea></label><div class="row"><button class="btn" data-x="naskah">Buat 3 pilihan lain</button><span class="mute" id="lamanaskah">${lamaNaskah()}</span></div>${ch('modeVO', [['ai', 'Suara AI'], ['rekam', 'Rekam sendiri'], ['file', 'Dari file']], modeVO)}${galatVO ? `<p class="err" role="alert">${esc(galatVO)}</p>` : ''}${isi}`;
  },
  sub() { return `<div class="row"><h2 class="grow">Subtitle</h2>${ck('subOn', 'Tampilkan', S.subOn)}</div><div class="chips"><button data-x="subnaskah">Buat dari naskah</button><button data-x="subsuara">Dengarkan suara video</button></div>${ch('subGaya', [['sorot', 'Sorot kata'], ['kuning', 'Kotak kuning'], ['hitam', 'Kotak hitam'], ['polos', 'Polos']], S.subGaya)}${rg('subUkuran', 'Besar huruf', 36, 110, 2, S.subUkuran)}${rg('subY', 'Posisi', 0.1, 0.92, 0.01, S.subY, (x) => persen(x * 100))}${S.sub.length ? S.sub.map((x, i) => `<div class="sb"><button data-s="${i}" aria-label="Putar dari ${mm(x.a)}">${dtk(x.a)}</button><input data-si="${i}" value="${esc(x.isi)}" aria-label="Subtitle ${i + 1}"><button class="ik" data-sh="${i}" aria-label="Hapus subtitle ${i + 1}">×</button></div>`).join('') : '<p class="mute">Belum ada subtitle. Pasang voice over dulu supaya waktunya pas, lalu buat dari naskah.</p>'}`; },
  teks() { return `${S.teks.map((x, i) => `<fieldset><legend>${x.jenis === 'hook' ? 'Teks pembuka' : x.jenis === 'stiker' || x.jenis === 'ajakan' ? 'Ajakan beli' : 'Teks ' + (i + 1)}</legend><input data-ti="${i}" value="${esc(x.isi)}" maxlength="90" aria-label="Isi teks">${x.jenis === 'hook' ? `<div class="chips">${HOOK().map((h) => `<button data-hk="${esc(h)}" data-i="${i}">${esc(h)}</button>`).join('')}</div>` : ''}${ch('tg.' + i, [['putih', 'Putih'], ['merah', 'Merah'], ['kuning', 'Kuning'], ['garis', 'Garis tepi']], x.gaya)}${rg(`t.${i}.ukuran`, 'Besar huruf', 36, 160, 2, x.ukuran)}${rg(`t.${i}.y`, 'Posisi', 0.06, 0.94, 0.01, x.y, (v) => persen(v * 100))}${x.akhir ? rg(`t.${i}.lama`, 'Detik terakhir', 1, Math.max(2, M.total(S)).toFixed(1), 0.5, x.lama, dtk) : rg(`t.${i}.a`, 'Muncul', 0, M.total(S).toFixed(1), 0.1, x.a, dtk) + rg(`t.${i}.b`, 'Hilang', 0, M.total(S).toFixed(1), 0.1, x.b, dtk)}<div class="chips"><button data-th="${i}">Hapus teks</button></div></fieldset>`).join('')}<div class="chips"><button data-x="teksbaru">Tambah teks</button><button data-x="ajakan">Tambah ajakan beli</button></div>`; },
  musik() { const m = S.musik && media.get(S.musik.id); return m ? `<h2>${esc(m.nama)}</h2>${rg('musik.vol', 'Volume', 0, 100, 1, S.musik.vol, persen)}${ck('musik.kecil', 'Mengecil saat voice over bicara', S.musik.kecil)}<div class="chips"><button data-x="pilihmusik">Ganti musik</button><button data-x="hapusmusik">Hapus musik</button></div>` : '<button class="btn big" data-x="pilihmusik">Pilih musik dari perangkat</button><p class="mute">Pakai musik yang boleh dipakai untuk promosi. Musik yang sedang tren lebih aman ditambahkan langsung di TikTok atau Instagram saat upload.</p>'; },
  gerak() { return `<h2>Gerak gambar</h2>${ch('efek', [['tanpa', 'Diam'], ['pelan', 'Zoom pelan'], ['selang', 'Zoom selang-seling'], ['hentak', 'Hentak'], ['goyang', 'Goyang']], S.efek)}<h2>Transisi antar klip</h2>${ch('transisi', [['potong', 'Potong langsung'], ['pudar', 'Halus'], ['geser', 'Geser'], ['zoom', 'Zoom'], ['kilat', 'Kilat']], S.transisi)}`; },
  warna() { return `<h2>Warna</h2>${ch('warna', [['asli', 'Asli'], ['hangat', 'Hangat'], ['sejuk', 'Sejuk'], ['pekat', 'Pekat'], ['lembut', 'Lembut'], ['klasik', 'Klasik'], ['hitamputih', 'Hitam putih']], S.warna)}${rg('cerah', 'Kecerahan', -60, 60, 2, S.cerah)}`; },
  ukuran() { return `<h2>Ukuran video</h2>${ch('rasio', [['9:16', '9:16 TikTok, Reels'], ['4:5', '4:5'], ['1:1', '1:1'], ['16:9', '16:9']], S.rasio)}<h2>Kalau bentuk videonya beda</h2>${ch('bingkai', [['penuh', 'Potong sampai penuh'], ['buram', 'Latar buram'], ['polos', 'Latar polos']], S.bingkai)}${S.bingkai === 'penuh' ? rg('geserX', 'Geser gambar', -1, 1, 0.02, S.geserX, (x) => Math.round(x * 100)) : ''}${S.bingkai === 'polos' ? ch('warnaLatar', [['#1b1614', 'Hitam'], ['#ffffff', 'Putih'], ['#ffd24a', 'Kuning'], ['#ffc2d9', 'Pink'], ['#b9d6e6', 'Biru']], S.warnaLatar) : ''}`; },
};
const lamaNaskah = () => 'Sekitar ' + Math.round(S.naskah.trim().length / 14) + ' detik dibaca';
const dengar = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4l13 8-13 8z"/></svg>';
function suaraAI(awal) {
  if (!online.suara) return `<p class="mute">${online.racikin ? 'Suara AI dan tiru suara belum diaktifkan pemilik aplikasi.' : 'Suara AI dan tiru suara hanya jalan di versi online Racikin, karena butuh layanan suara.'} Rekam sendiri dan file suara tetap bisa dipakai.</p>`;
  if (!daftarAI.length) return `<div class="drv"><input id="kode" type="password" autocomplete="off" placeholder="Kode akses" aria-label="Kode akses suara AI" value="${esc(kode)}"><button class="btn ink" data-x="kode">Buka</button></div><p class="mute">Minta kodenya ke pemilik aplikasi.</p>`;
  const semua = [...suaraku.map((x) => ({ ...x, jenis: 'Tiruan', milik: 1 })), ...daftarAI]; if (!semua.some((x) => x.id === suaraPilih)) suaraPilih = semua[0].id; const kini = semua.find((x) => x.id === suaraPilih);
  return `<div class="su">${semua.map((x) => `<div class="${x.id === suaraPilih ? 'on' : ''}"><button data-v="${esc(x.id)}" aria-pressed="${x.id === suaraPilih}">${esc(x.nama)}<small>${esc(x.jenis)}</small></button>${x.contoh ? `<button data-dengar="${esc(x.contoh)}" aria-label="Dengar contoh ${esc(x.nama)}">${dengar}</button>` : ''}</div>`).join('')}</div>${ch('nada', [['tenang', 'Tenang'], ['santai', 'Santai'], ['semangat', 'Semangat']], nada)}${awal ? '' : '<button class="btn red big" data-x="bicara">Jadikan naskah ini suara</button>'}${kini.milik ? `<button class="btn" data-x="hapussuara">Hapus suara ${esc(kini.nama)}</button>` : ''}
  <details${contoh || rekam || tiruBuka ? ' open' : ''}><summary>Tiru suaraku atau rekaman yang ada</summary><fieldset><p class="mute">Siapkan rekaman satu orang bicara, 1 sampai 2 menit, tanpa musik.</p><div class="chips"><button data-x="contohrekam">${rekam?.untuk === 'contoh' ? 'Berhenti merekam' : 'Rekam contoh'}</button><button data-x="contohfile">Pilih rekaman yang ada</button></div>${contoh ? `<p><b>${esc(contoh.nama)}</b>, ${mm(contoh.buf.duration)}</p>` : ''}<input id="namasuara" maxlength="40" placeholder="Nama suara, misal Suaraku" aria-label="Nama suara" value="${esc(contoh?.label || '')}"><label class="c"><input type="checkbox" id="bersih" checked>Bersihkan suara latar</label><label class="c"><input type="checkbox" id="izin">Ini suaraku sendiri, atau pemiliknya sudah mengizinkan suaranya ditiru</label><button class="btn ink" data-x="tiru"${contoh ? '' : ' disabled'}>Tiru suara ini</button><p class="mute">Rekaman contoh dikirim ke ElevenLabs untuk membuat tiruannya.</p></fieldset></details>`;
}
let nada = 'santai', tiruBuka = false;
function lukisVsetup() { if ($('#bahan').hidden) return; $('#vsetup').innerHTML = (galatVO ? `<p class="err" role="alert">${esc(galatVO)}</p>` : '') + (online.suara ? suaraAI(true) : '<p class="mute">Suara otomatis aktif di versi online dengan suara AI. Di sini, kamu bisa merekam suaramu setelah videonya jadi.</p>'); }
const suaraRekam = () => `<button id="rek" class="${rekam?.untuk === 'vo' ? 'on' : ''}" data-x="rekam" aria-label="${rekam?.untuk === 'vo' ? 'Berhenti merekam' : 'Mulai merekam'}"><i></i></button><p style="text-align:center;font-weight:700" id="rekjam">${rekam?.untuk === 'vo' ? '0:00' : 'Baca naskah di atas sambil merekam'}</p>`;
function lukisPanel() { if ($('#editor').hidden) return; const f = document.activeElement; if (f && $('#panel').contains(f) && /TEXT|INPUT/.test(f.tagName) && f.type !== 'range' && f.type !== 'checkbox') return; $('#panel').innerHTML = PANEL[alat](); }
const paksaPanel = () => { tiruBuka = !!$('details[open]'); document.activeElement?.blur?.(); lukisPanel(); lukisVsetup(); tiruBuka = false; };
// Geseran: satu langkah "urungkan" untuk satu geseran penuh.
let awalGeser = null;
function setNilai(n, v) {
  const p = n.split('.');
  if (p[0] === 'k') { const k = S.klip[ik()], s = sumber.get(k.src); if (p[1] === 'a') k.a = jepit(v, 0, k.b - 0.2); else if (p[1] === 'b') k.b = jepit(v, k.a + 0.2, s.dur); else k[p[1]] = v; return k[p[1]]; }
  if (p[0] === 't') { const x = S.teks[p[1]]; x[p[2]] = v; if (p[2] === 'a') x.b = Math.max(x.b, v + 0.3); if (p[2] === 'b') x.a = Math.min(x.a, Math.max(0, v - 0.3)); return v; }
  if (n === 'vo.mulai') { const d = v - S.vo.mulai; S.sub.forEach((x) => { x.a = Math.max(0, x.a + d); x.b = Math.max(0, x.b + d); }); }
  if (p.length === 2) return (S[p[0]][p[1]] = v); return (S[n] = v);
}
const catat = () => { lalu.push(awalGeser); depan = []; awalGeser = null; };
$('#panel').addEventListener('input', (e) => {
  const d = e.target.dataset;
  if (d.r) { stop(); awalGeser ??= JSON.stringify(S); const v = setNilai(d.r, +e.target.value), q = /%/.test(e.target.nextElementSibling.textContent); e.target.value = v; const P2 = { 'k.laju': (x) => x.toFixed(2).replace('.', ',') + 'x' }[d.r] || (/(\.a|\.b|\.lama|\.mulai)$/.test(d.r) ? dtk : q ? (x) => persen(/Y$|\.y$/.test(d.r) ? x * 100 : x) : d.r === 'geserX' ? (x) => Math.round(x * 100) : (x) => x); e.target.nextElementSibling.textContent = P2(v); if (d.r === 'k.a' || d.r === 'k.b') { const i = ik(); T0 = S.klip.slice(0, i).reduce((n, k) => n + M.panjang(k), 0) + (d.r === 'k.b' ? M.panjang(S.klip[i]) - 0.05 : 0); } hasil = null; garis(); lompat(); }
  else if (e.target.id === 'naskah') { S.naskah = e.target.value; $('#lamanaskah').textContent = lamaNaskah(); simpanNanti(); }
  else if (d.si || d.ti) { awalGeser ??= JSON.stringify(S); (d.si ? S.sub[d.si] : S.teks[d.ti]).isi = e.target.value; hasil = null; garis(); lompat(); }
});
$('#panel').addEventListener('change', (e) => {
  const d = e.target.dataset; if (d.t) ubah((s) => { const p = d.t.split('.'); p[1] ? s[p[0]][p[1]] = e.target.checked : s[p[0]] = e.target.checked; });
  else if (awalGeser) { catat(); $('#urung').disabled = false; $('#ulang').disabled = true; simpanNanti(); }
});
const pilihFile = (jenis) => new Promise((ok) => { const i = document.createElement('input'); i.type = 'file'; i.accept = jenis; i.onchange = () => ok(i.files[0]); i.click(); });
const SUARA = 'audio/*,video/*,.mp3,.wav,.m4a,.aac,.ogg,.opus,.mp4,.mov';
async function simpanMedia(blob, nama) { const buf = await M.bukaAudio(blob, audio()), k = id(); media.set(k, { blob, nama, buf }); return k; }
async function pasangVO(blob, nama) { stop(); const k = await simpanMedia(blob, nama); galatVO = ''; ubah((s) => isiVO(s, k, null)); pesan('Voice over terpasang, suara asli dimatikan'); paksaPanel(); }
/* subtitle */
const keping = (kata) => { const r = []; let n = []; for (const k of kata) { n.push(k); if (n.length >= 4 || /[.!?,]$/.test(k.t) || n.map((x) => x.t).join(' ').length > 22) { r.push(n); n = []; } } if (n.length) r.push(n); for (let i = r.length - 1; i > 0; i--) if (r[i].length === 1 && r[i][0].t.length < 5) r[i - 1].push(...r.splice(i, 1)[0]); return r.map((x) => ({ a: x[0].a, b: x[x.length - 1].b, isi: x.map((y) => y.t).join(' ').replace(/[.,]$/, '') })).map((x, i, z) => ({ ...x, b: z[i + 1] && z[i + 1].a - x.b < 0.4 ? z[i + 1].a : x.b + 0.15 })); };
function subNaskah(teks, mulai, lama) { const kata = teks.trim().split(/\s+/).filter(Boolean), berat = kata.map((k) => k.length + 1 + (/[.!?]$/.test(k) ? 6 : /,$/.test(k) ? 3 : 0)), n = berat.reduce((a, b) => a + b, 0); let t = mulai; return keping(kata.map((k, i) => { const l = lama * berat[i] / n, x = { t: k, a: t, b: t + l }; t += l; return x; })); }
function subHuruf(d) { const r = []; let k = null; d.huruf.forEach((h, i) => { if (/\s/.test(h)) { k = null; return; } if (!k) r.push(k = { t: '', a: d.mulai[i], b: 0 }); k.t += h; k.b = d.akhir[i]; }); return keping(r); }
/* rekam */
async function mulaiRekam(untuk) {
  if (rekam) { rekam.r.stop(); return; } stop(); galatVO = '';
  try {
    const st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }), r = new MediaRecorder(st), bag = [], t = performance.now();
    r.ondataavailable = (e) => bag.push(e.data); const j = setInterval(() => { const x = $('#rekjam'); if (x) x.textContent = mm((performance.now() - t) / 1000); }, 250);
    r.onstop = async () => { clearInterval(j); st.getTracks().forEach((x) => x.stop()); rekam = null; const b = new Blob(bag, { type: r.mimeType }); try { if (untuk === 'vo') await pasangVO(b, 'Rekaman suara'); else await pasangContoh(b, 'Rekaman contoh'); } catch (e) { galatVO = salah(e); } paksaPanel(); };
    rekam = { r, untuk }; r.start(500);
  } catch (e) { galatVO = e.name === 'NotAllowedError' ? 'Izin mikrofon belum diberikan. Izinkan mikrofon di browser, atau pakai file suara.' : 'Mikrofon tidak bisa dipakai di sini. Rekam dengan aplikasi perekam, lalu pilih lewat "Dari file".'; }
  paksaPanel();
}
async function pasangContoh(blob, nama) { const buf = await M.bukaAudio(blob, audio()); if (buf.duration < 10) throw new Error('Contoh suaranya terlalu pendek. Siapkan minimal 10 detik, lebih bagus 1 sampai 2 menit.'); contoh = { nama, buf, label: $('#namasuara')?.value || '' }; galatVO = ''; }
async function api(jalur, isi) { const r = await fetch('/api/' + jalur, { method: isi ? 'POST' : 'GET', headers: { 'x-kode': kode, ...(isi && !(isi instanceof FormData) ? { 'content-type': 'application/json' } : {}) }, body: isi instanceof FormData ? isi : isi && JSON.stringify(isi) }), d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.galat || 'Server tidak menjawab. Coba lagi.'); return d; }
async function kerja(b, t, f) { const s = b.innerHTML; b.disabled = true; b.textContent = t; galatVO = ''; try { await f(); } catch (e) { galatVO = salah(e); } b.innerHTML = s; b.disabled = false; paksaPanel(); if (galatVO) $('#panel .err, #vsetup .err')?.scrollIntoView({ block: 'center' }); }
const bukaSuara = async () => { daftarAI = (await api('suara')).suara; ingat.set('rk-kode', kode); };
function paskan(s, mau) {
  let T = M.total(s);
  if (T > mau) { while (s.klip.length > 1 && T - M.panjang(s.klip[s.klip.length - 1]) >= mau) T -= M.panjang(s.klip.pop()); const k = s.klip[s.klip.length - 1]; k.b = Math.max(k.a + 0.2, k.b - (T - mau) * k.laju); return; }
  for (const k of s.klip) { const d = sumber.get(k.src).dur, tamb = Math.min(mau - T, (d - k.b) / k.laju, 1); if (tamb > 0) { k.b += tamb * k.laju; T += tamb; } }
  for (let i = 0; T < mau - 0.05 && i < 300; i++) { const k = s.klip[i], p = Math.min(M.panjang(k), mau - T); s.klip.push({ ...k, id: id(), b: k.a + p * k.laju }); T += p; }
}
function samakan() { stop(); ubah((s) => paskan(s, s.vo.mulai + media.get(s.vo.id).buf.duration + 0.3)); pesan('Panjang video sudah sama dengan voice over'); }
const AKSI = {
  hapus: hapusKlip, ganda: () => ubah((s) => { const i = ik(), n = { ...s.klip[i], id: id() }; s.klip.splice(i + 1, 0, n); pilihan = n.id; }),
  kiri: () => tukar(-1), kanan: () => tukar(1), balik: () => ubah((s) => { const k = s.klip[ik()]; k.balik = !k.balik; }), samavol: () => { const v = S.klip[ik()].vol; ubah((s) => s.klip.forEach((k) => { k.vol = v; })); pesan('Suara semua klip sudah sama'); },
  async jeda() { const k = S.klip[ik()], s = sumber.get(k.src), b = M.bagianBicara(await M.kerasSuara(s), s.dur)?.map((x) => ({ a: Math.max(x.a, k.a), b: Math.min(x.b, k.b) })).filter((x) => x.b - x.a > 0.25); if (!b?.length) return pesan('Tidak ada bicara yang jelas di klip ini.'); if (b.length === 1 && b[0].b - b[0].a > k.b - k.a - 0.3) return pesan('Klip ini tidak punya jeda panjang.'); ubah((z) => { const n = b.map((x) => ({ ...k, id: id(), ...x })); z.klip.splice(ik(), 1, ...n); pilihan = n[0].id; }); pesan('Jeda dibuang, klip jadi ' + b.length + ' potong'); },
  async tambah() { const f = await pilihFile('video/*'); if (!f) return; const k = id(); await tunggu('Membaca video', async (l) => { l(0.3, 'Membaca ' + f.name); await pasang(f, f.name, k); ubah((s) => { const n = kl({ src: k, a: 0, b: sumber.get(k).dur, vol: s.vo ? 0 : 100 }); s.klip.splice(ik() + 1, 0, n); pilihan = n.id; }); }); },
  naskah: () => { S.benih++; paksaPanel(); }, rekam: () => mulaiRekam('vo'), contohrekam: () => mulaiRekam('contoh'),
  async pilihvo(b) { const f = await pilihFile(SUARA); if (f) kerja(b, 'Membaca suara', () => pasangVO(f, f.name)); }, async contohfile(b) { const f = await pilihFile(SUARA); if (f) kerja(b, 'Membaca suara', () => pasangContoh(f, f.name)); },
  pasdurasi: samakan, bisu: () => { ubah((s) => s.klip.forEach((k) => { k.vol = 0; })); pesan('Suara asli dimatikan'); }, hapusvo: () => ubah((s) => { s.vo = null; tanpaVO(s); }),
  kode: (b) => { kode = $('#kode').value.trim(); kerja(b, 'Membuka', bukaSuara); },
  bicara: (b) => kerja(b, 'Membuat suara', suaraOtomatis),
  tiru: (b) => { const nama = $('#namasuara').value.trim(), ok = $('#izin').checked, bersih = $('#bersih').checked; contoh.label = nama; kerja(b, 'Meniru suara', async () => { if (!nama) throw new Error('Beri nama suaranya dulu.'); if (!ok) throw new Error('Centang persetujuan pemilik suara dulu.'); const f = new FormData(); f.append('nama', nama); f.append('izin', 'ya'); f.append('bersih', bersih ? 'ya' : 'tidak'); f.append('file', M.keWav(contoh.buf, 44100, 150), 'contoh.wav'); const d = await api('tiru', f); suaraku.unshift(d); ingat.set('rk-suaraku', JSON.stringify(suaraku)); suaraPilih = d.id; contoh = null; pesan('Suara ' + nama + ' siap dipakai'); }); },
  hapussuara: (b) => kerja(b, 'Menghapus', async () => { const v = suaraku.find((x) => x.id === suaraPilih); await api('hapus', { id: v.id, tiket: v.tiket }); suaraku = suaraku.filter((x) => x !== v); ingat.set('rk-suaraku', JSON.stringify(suaraku)); pesan('Suara sudah dihapus'); }),
  subnaskah: () => { const t = S.naskah.trim(); if (!t) return pesan('Naskahnya masih kosong. Isi di Voice over.'); const v = S.vo && media.get(S.vo.id).buf; ubah((s) => { s.sub = subNaskah(t, v ? s.vo.mulai : 0, v ? v.duration : M.total(s)); s.subOn = true; }); },
  async subsuara() { if (!online.suara) return pesan('Fitur ini butuh versi online dengan suara AI aktif. Pakai "Buat dari naskah".', 6000); if (!daftarAI.length) { alat = 'suara'; modeVO = 'ai'; alatan(); lukisPanel(); return pesan('Masukkan kode akses dulu.'); } const d = await tunggu('Mendengarkan videomu', async (k) => { const w = M.keWav(await M.campurAudio(S, sumber, media, (p) => k(p * 0.5, 'Menyiapkan suara'), true)); k(0.6, 'Menulis subtitle'); const f = new FormData(); f.append('file', w, 'suara.wav'); return api('teks', f); }); if (!d) return; if (!d.kata.length) return pesan('Tidak ada bicara yang terdengar.'); ubah((s) => { s.sub = keping(d.kata); s.subOn = true; }); },
  ajakan: () => ubah((s) => s.teks.push(teksBaru({ jenis: 'ajakan', isi: 'Cek keranjang kuning', gaya: 'kuning', ukuran: 60, y: 0.87, akhir: true, lama: Math.min(4, M.total(s) / 2) }))),
  teksbaru: () => ubah((s) => s.teks.push(teksBaru({ isi: 'Teks baru', y: 0.4, a: T0, b: Math.min(M.total(s), T0 + 3) }))),
  async pilihmusik(b) { const f = await pilihFile(SUARA); if (f) kerja(b, 'Membaca musik', async () => { stop(); const k = await simpanMedia(f, f.name.replace(/\.\w+$/, '')); ubah((s) => { s.musik = { id: k, vol: s.musik?.vol ?? 30, kecil: s.musik?.kecil ?? true }; }); }).then(() => { if (galatVO) pesan(galatVO, 6000); }); }, hapusmusik: () => ubah((s) => { s.musik = null; }),
};
function tukar(d) { const i = ik(), j = i + d; if (j < 0 || j >= S.klip.length) return; stop(); ubah((s) => { [s.klip[i], s.klip[j]] = [s.klip[j], s.klip[i]]; }); }
let pemutar;
for (const w of ['#panel', '#vsetup']) $(w).addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b || b.disabled) return; const d = b.dataset, c = b.closest('[data-c]')?.dataset.c;
  if (d.x) return AKSI[d.x](b);
  if (d.p3) return pakaiNaskah(+d.p3);
  if (c === 'modeVO') { modeVO = d.k; galatVO = ''; paksaPanel(); if (modeVO === 'ai' && online.suara && kode && !daftarAI.length) bukaSuara().then(paksaPanel, () => {}); return; }
  if (c === 'nada') { nada = d.k; return paksaPanel(); }
  if (c) { stop(); ubah((s) => { if (c.startsWith('tg.')) s.teks[c.slice(3)].gaya = d.k; else s[c] = d.k; }); return; }
  if (d.v) { suaraPilih = d.v; ingat.set('rk-suara', d.v); return paksaPanel(); }
  if (d.dengar) { stop(); pemutar?.pause(); if (/^https:\/\//.test(d.dengar)) { pemutar = new Audio(d.dengar); pemutar.play().catch(() => pesan('Contoh suara tidak bisa diputar.')); } return; }
  if (d.s) { stop(); T0 = S.sub[d.s].a + 0.02; return lompat(); }
  if (d.sh) { document.activeElement.blur(); return ubah((s) => s.sub.splice(d.sh, 1)); } if (d.th) return ubah((s) => s.teks.splice(d.th, 1)); if (d.hk) return ubah((s) => { s.teks[d.i].isi = d.hk; });
});

/* ---------- ekspor ---------- */
let mutu = '1080'; chips($('#mutu'), [['720', '720p, lebih cepat'], ['1080', '1080p']], mutu, (k) => { mutu = k; hasil = null; tampilJadi(); });
function halEkspor() { $('#caption').value = S.caption; caption3(); const c = $('#sampul'); c.width = kv.width; c.height = kv.height; c.getContext('2d').drawImage(kv, 0, 0); tampilJadi(); }
function tampilJadi() { const v = $('#hasil'); if (v.src) { URL.revokeObjectURL(v.src); v.removeAttribute('src'); } v.hidden = !hasil; $('#sampul').hidden = !!hasil; $('#jadi').hidden = !hasil; $('#buat').hidden = !!hasil; if (hasil) { v.src = URL.createObjectURL(hasil.blob); $('#infojadi').textContent = `${hasil.W} x ${hasil.H}, ${mm(hasil.T)}, ${(hasil.blob.size / 1e6).toFixed(1).replace('.', ',')} MB`; const b = bisaBagi(); $('#bagikan').hidden = !b; $('#infobagi').hidden = !b; $('#simpan').classList.toggle('red', !b); } }
const namaFile = () => ((P.nama || 'video-affiliate') + ' ' + S.nama).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'video-affiliate';
const berkas = () => new File([hasil.blob], namaFile() + '.mp4', { type: 'video/mp4' });
const bisaBagi = () => { try { return !window.claude && !!navigator.canShare?.({ files: [berkas()] }); } catch { return false; } };
const simpanVideo = async () => { stop(); await lompat(); ke('ekspor'); if (!hasil) buatVideo(); }; $('#lanjut').onclick = $('#psimpan').onclick = simpanVideo; $('#pedit').onclick = () => { alat = 'potong'; alatan(); ke('editor'); }; $('#keeditor').onclick = () => ke(V.length > 1 ? 'pilihan' : 'editor'); $('#editlagi').onclick = () => ke('editor'); $('#kembali').onclick = () => ke(V.length > 1 ? 'pilihan' : 'bahan'); $('#kebahan').onclick = () => ke('bahan');
const buatVideo = async () => { const kunci = await navigator.wakeLock?.request('screen').catch(() => null); const r = await tunggu('Membuat video', (k) => M.ekspor(S, sumber, media, { tinggi: +mutu, kabar: k, batal: () => batal })); kunci?.release?.(); if (r) { hasil = r; tampilJadi(); if (r.vc !== 'avc') pesan('Browser ini tidak punya H.264, jadi videonya VP9. Untuk TikTok, lebih aman buat ulang lewat Chrome atau Safari di HP.', 9000); } }; $('#buat').onclick = buatVideo;
async function simpanFile(blob, nama) {
  if (window.claude) { unduh ||= await window.claude.use('downloads').catch(() => null); if (!unduh) return pesan('Menyimpan file tidak tersedia di tampilan ini. Pakai versi online Racikin.', 7000); try { await unduh.save({ filename: nama, data: blob }); } catch (e) { pesan('File belum tersimpan. Coba lagi.'); console.error(e); } return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nama; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
$('#simpan').onclick = () => simpanFile(hasil.blob, namaFile() + '.mp4');
$('#bagikan').onclick = () => navigator.share({ files: [berkas()], text: S.caption }).catch((e) => { if (e.name !== 'AbortError') pesan('Tidak bisa dibagikan langsung. Simpan dulu videonya.'); });
$('#simpansampul').onclick = () => $('#sampul').toBlob((b) => simpanFile(b, namaFile() + '-sampul.jpg'), 'image/jpeg', 0.92);
$('#caption').oninput = (e) => { S.caption = e.target.value; caption3(); simpanNanti(); };
function caption3() { $('#caption3').innerHTML = kartu3('caption'); }
$('#caption3').onclick = (e) => { const b = e.target.closest('[data-p3]'); if (!b) return; S.caption = pilihan3()[b.dataset.p3].caption; $('#caption').value = S.caption; caption3(); simpanNanti(); };
$('#salin').onclick = () => navigator.clipboard.writeText($('#caption').value).then(() => pesan('Caption disalin'), () => { $('#caption').select(); pesan('Tekan lama teksnya untuk menyalin'); });

/* ---------- mulai ---------- */
isiForm(); alatan();
addEventListener('resize', () => { if (!$('#editor').hidden) garis(); });
toko('readonly', (s) => s.get('proyek')).then((d) => { if (d && !sumber.size) $('#lanjutkan').hidden = false; }); $('#lanjutkan').onclick = async () => { await bukaLagi(); $('#lanjutkan').hidden = true; };
fetch('/api/status').then((r) => r.json()).then(async (d) => { if (d.racikin) { online = d; if (d.suara && kode) await bukaSuara().catch(() => {}); } }).catch(() => {}).finally(() => { if (!online.drive) $('#drvinfo').textContent = 'Link Drive hanya jalan di versi online Racikin. Di sini, pilih videonya dari perangkat.'; lukisVsetup(); });
if (!('VideoEncoder' in window)) galat('Browser ini belum mendukung edit video. Buka lewat Chrome, Edge, atau Safari versi terbaru.');
