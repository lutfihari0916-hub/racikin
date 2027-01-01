// Server kecil Racikin untuk Cloudflare Pages.
// Variabel (Settings > Variables and Secrets):
//   ELEVENLABS_API_KEY  kunci ElevenLabs, untuk suara AI, tiru suara, dan subtitle otomatis
//   KODE_AKSES          kode yang harus diketik pengguna sebelum memakai kuota suara di atas
//   MODEL_SUARA         opsional, bawaan eleven_multilingual_v2
// Tanpa kedua kunci pertama, aplikasi tetap jalan dan hanya fitur suara AI yang mati.
const EL = 'https://api.elevenlabs.io';
const json = (x, status = 200) => new Response(JSON.stringify(x), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
class Galat extends Error { constructor(pesan, status = 400) { super(pesan); this.status = status; } }

export default {
  async fetch(req, asli) {
    const env = { ...asli, ASSETS: asli.ASSETS, ELEVENLABS_API_KEY: (asli.ELEVENLABS_API_KEY || '').trim(), KODE_AKSES: (asli.KODE_AKSES || '').trim() };
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    try {
      // hanya untuk halaman aplikasi ini sendiri
      const asal = req.headers.get('origin'), situs = req.headers.get('sec-fetch-site');
      if ((asal && asal !== url.origin) || (situs && situs !== 'same-origin')) throw new Galat('Tidak diizinkan.', 403);
      const rute = req.method + ' ' + url.pathname;
      if (rute === 'GET /api/status') return json({ racikin: true, drive: true, suara: siap(env) });
      if (rute === 'GET /api/drive') return await drive(url.searchParams.get('id') || '');
      if (!siap(env)) throw new Galat('Suara AI belum diaktifkan oleh pemilik aplikasi.', 503);
      if (!(await samaKode((req.headers.get('x-kode') || '').trim(), env.KODE_AKSES))) throw new Galat('Kode akses salah.', 401);
      if (rute === 'GET /api/suara') return await daftarSuara(env);
      if (rute === 'POST /api/tiru') return await tiru(req, env);
      if (rute === 'POST /api/bicara') return await bicara(req, env);
      if (rute === 'POST /api/hapus') return await hapus(req, env);
      if (rute === 'POST /api/teks') return await teks(req, env);
      throw new Galat('Tidak ditemukan.', 404);
    } catch (e) {
      if (!(e instanceof Galat)) console.error(e);
      return json({ galat: e instanceof Galat ? e.message : 'Server sedang bermasalah. Coba lagi sebentar.' }, e.status || 500);
    }
  },
};
const siap = (env) => !!(env.ELEVENLABS_API_KEY && env.KODE_AKSES);
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const sidik = async (s) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const samaKode = async (a, b) => (await sidik(a)) === (await sidik(b));
// Tiket: suara hanya bisa dipakai atau dihapus oleh yang memegang tiketnya, jadi hasil tiruan tidak terlihat pengguna lain.
async function tiket(env, id) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.ELEVENLABS_API_KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode('suara:' + id)));
}
async function cekSuara(env, b) {
  if (!/^[A-Za-z0-9]{8,40}$/.test(b.id || '') || (b.tiket || '') !== (await tiket(env, b.id))) throw new Galat('Suara ini tidak bisa dipakai. Pilih suara lain.', 403);
}
async function el(env, jalur, init = {}) {
  const r = await fetch(EL + jalur, { ...init, headers: { ...(init.headers || {}), 'xi-api-key': env.ELEVENLABS_API_KEY } });
  if (r.ok) return r;
  const d = (await r.json().catch(() => ({})))?.detail, x = Array.isArray(d) ? { message: d[0]?.msg, status: 'validation' } : typeof d === 'string' ? { message: d } : d || {};
  const semua = [x.status, x.code, x.type, x.message].filter(Boolean).join(' '), rinci = ` (${r.status}${x.status || x.code ? ' ' + String(x.status || x.code).slice(0, 60) : ''})`;
  console.error('ElevenLabs', jalur.split('?')[0], r.status, semua.slice(0, 400));
  if (/missing_permission|missing the permission/i.test(semua)) { const izin = semua.match(/permission[s]? ([a-z_]+_[a-z_]+)/)?.[1]; throw new Galat(`API key ElevenLabs belum punya izin${izin ? ' "' + izin + '"' : ' yang dibutuhkan'}. Pemilik aplikasi perlu menyalakannya di pengaturan API key.` + rinci, 502); }
  if (/quota|credit/i.test(semua)) throw new Galat('Kuota suara AI habis, atau batas pemakaian API key sudah tercapai.' + rinci, 402);
  if (/unusual_activity/i.test(semua)) throw new Galat('ElevenLabs membatasi akun gratis ini. Biasanya perlu paket berbayar.' + rinci, 402);
  if (r.status === 402 || /voice_limit|can_not_use_instant|subscription|paid|payment/i.test(semua)) throw new Galat('Paket ElevenLabs pemilik aplikasi belum mencakup ini, atau jatah suara tiruannya sudah penuh.' + rinci, 402);
  if (r.status === 401 || /invalid_api_key/i.test(semua)) throw new Galat('API key ElevenLabs tidak berlaku. Pemilik aplikasi perlu menyalin ulang kuncinya.' + rinci, 502);
  if (r.status === 403) throw new Galat('ElevenLabs menolak API key ini. Periksa izin dan pembatasan IP-nya.' + rinci, 502);
  if (r.status === 429) throw new Galat('Sedang banyak yang memakai. Coba lagi sebentar.' + rinci, 429);
  throw new Galat('ElevenLabs menolak permintaan ini: ' + String(x.message || 'tanpa keterangan').slice(0, 160) + rinci, 502);
}
async function daftarSuara(env) {
  const d = await (await el(env, '/v2/voices?voice_type=default&page_size=100')).json();
  const s = (d.voices || []).filter((v) => !['cloned', 'generated'].includes(v.category) && !v.is_owner).slice(0, 24);
  return json({ suara: await Promise.all(s.map(async (v) => ({ id: v.voice_id, nama: v.name.split(/\s[-–]/)[0], jenis: v.labels?.gender === 'female' ? 'Perempuan' : v.labels?.gender === 'male' ? 'Laki-laki' : '', contoh: v.preview_url || '', tiket: await tiket(env, v.voice_id) }))) });
}
async function tiru(req, env) {
  const f = await req.formData(), file = f.get('file'), nama = String(f.get('nama') || '').trim().slice(0, 40);
  if (f.get('izin') !== 'ya') throw new Galat('Centang persetujuan pemilik suara dulu.');
  if (!nama) throw new Galat('Beri nama suaranya dulu.');
  if (!file || typeof file === 'string' || file.size > 15e6) throw new Galat('Rekaman tidak ada atau terlalu besar.');
  const k = new FormData();
  k.append('name', nama); k.append('files', file, 'contoh.wav'); k.append('remove_background_noise', f.get('bersih') === 'ya' ? 'true' : 'false');
  k.append('description', 'Dibuat lewat Racikin dengan pernyataan izin pemilik suara');
  const d = await (await el(env, '/v1/voices/add', { method: 'POST', body: k })).json();
  return json({ id: d.voice_id, nama, tiket: await tiket(env, d.voice_id) });
}
async function bicara(req, env) {
  const b = await req.json().catch(() => ({})); await cekSuara(env, b);
  const t = String(b.teks || '').trim();
  if (!t) throw new Galat('Naskahnya masih kosong.');
  if (t.length > 2500) throw new Galat('Naskah paling panjang 2.500 huruf.');
  const n = (x, d) => (Number.isFinite(+x) ? Math.min(1, Math.max(0, +x)) : d);
  const r = await el(env, `/v1/text-to-speech/${b.id}/with-timestamps?output_format=mp3_44100_128`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: t, model_id: env.MODEL_SUARA || 'eleven_multilingual_v2', voice_settings: { stability: n(b.stabil, 0.5), similarity_boost: 0.8, style: n(b.gaya, 0.2), speed: Math.min(1.2, Math.max(0.7, +b.laju || 1)) } }) });
  const d = await r.json(), a = d.alignment || {};
  return json({ audio: d.audio_base64, huruf: a.characters || [], mulai: a.character_start_times_seconds || [], akhir: a.character_end_times_seconds || [] });
}
async function hapus(req, env) {
  const b = await req.json().catch(() => ({})); await cekSuara(env, b);
  const v = await (await el(env, '/v1/voices/' + b.id)).json();
  if (v.category !== 'cloned') throw new Galat('Hanya suara tiruan yang bisa dihapus.');
  await el(env, '/v1/voices/' + b.id, { method: 'DELETE' });
  return json({ ok: true });
}
async function teks(req, env) {
  const f = await req.formData(), file = f.get('file');
  if (!file || typeof file === 'string' || file.size > 25e6) throw new Galat('Suara video tidak ada atau terlalu panjang.');
  const k = new FormData(); k.append('model_id', 'scribe_v2'); k.append('file', file, 'suara.wav'); k.append('language_code', 'id'); k.append('tag_audio_events', 'false');
  const d = await (await el(env, '/v1/speech-to-text', { method: 'POST', body: k })).json();
  return json({ kata: (d.words || []).filter((w) => w.type === 'word').map((w) => ({ t: w.text, a: w.start, b: w.end })) });
}
async function drive(id) {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(id)) throw new Galat('Link Drive tidak dikenali.');
  const dasar = 'https://drive.usercontent.google.com/download?id=' + id + '&export=download&confirm=t';
  let r = await fetch(dasar);
  if ((r.headers.get('content-type') || '').includes('text/html')) { // halaman peringatan file besar
    const h = (await r.text()).slice(0, 200000), u = h.match(/name="uuid" value="([\w-]+)"/);
    if (!u) throw new Galat(/quota|too many/i.test(h) ? 'File Drive ini sedang terlalu sering diunduh. Coba lagi nanti.' : 'File Drive ini belum bisa diakses. Di Google Drive, ubah aksesnya jadi "Siapa saja yang memiliki link".', 403);
    r = await fetch(dasar + '&uuid=' + u[1]);
  }
  const tipe = r.headers.get('content-type') || '';
  if (!r.ok || tipe.includes('text/html')) throw new Galat(r.status === 404 ? 'File Drive tidak ditemukan.' : 'File Drive ini belum bisa diakses. Di Google Drive, ubah aksesnya jadi "Siapa saja yang memiliki link".', 403);
  if (!/^(video|audio)\/|octet-stream/.test(tipe)) throw new Galat('Link Drive itu bukan file video.', 415);
  const nama = (r.headers.get('content-disposition') || '').match(/filename\*=UTF-8''([^;]+)|filename="([^"]+)"/);
  let n = 'Video dari Drive'; try { n = decodeURIComponent(nama?.[1] || nama?.[2] || n); } catch { /* pakai nama bawaan */ }
  const h = new Headers({ 'content-type': /^(video|audio)\/[\w.+-]+$/.test(tipe.split(';')[0]) ? tipe.split(';')[0] : 'application/octet-stream', 'content-disposition': 'attachment', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', 'x-nama': encodeURIComponent(n) });
  const p = r.headers.get('content-length'); if (p) h.set('x-ukuran', p);
  return new Response(r.body, { headers: h });
}
