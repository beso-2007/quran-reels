// Static data + loaders. Everything is fetched from this app's own origin.

// Every reciter below was checked to serve per-ayah mp3s for all 114 surahs from a host that
// sends CORS headers, so nothing in this list can fail at generation time.
//   src "quran"    -> quran.com's own per-verse file, the recording its word timings were
//                     measured on, so `timings` (its recitation id) lines up exactly.
//   src "everyayah"-> everyayah.com; no word timings exist, so the highlight is estimated
//                     from word length.
export const RECITERS = [
  { id: "Abdul_Basit_Mujawwad_128kbps", ar: "عبد الباسط عبد الصمد", style: "مجود", src: "quran", path: "AbdulBaset/Mujawwad/mp3/", timings: 1 },
  { id: "Abdul_Basit_Murattal_192kbps", ar: "عبد الباسط عبد الصمد", style: "مرتل", src: "quran", path: "AbdulBaset/Murattal/mp3/", timings: 2 },
  { id: "Abdullaah_3awwaad_Al-Juhaynee_128kbps", ar: "عبد الله عواد الجهني", src: "ea" },
  { id: "Abdullah_Basfar_192kbps", aligned: true, ar: "عبد الله بصفر", src: "ea" },
  { id: "Abdullah_Matroud_128kbps", ar: "عبد الله المطرود", src: "ea" },
  { id: "Abdurrahmaan_As-Sudais_192kbps", ar: "عبد الرحمن السديس", src: "quran", path: "Sudais/mp3/", timings: 3 },
  { id: "Abu_Bakr_Ash-Shaatree_128kbps", ar: "أبو بكر الشاطري", src: "quran", path: "Shatri/mp3/", timings: 4 },
  { id: "Ahmed_Neana_128kbps", aligned: true, ar: "أحمد نعينع", src: "ea" },
  { id: "Ahmed_ibn_Ali_al-Ajamy_128kbps_ketaballah.net", aligned: true, ar: "أحمد بن علي العجمي", src: "ea" },
  { id: "Akram_AlAlaqimy_128kbps", aligned: true, ar: "أكرم العلاقمي", src: "ea" },
  { id: "Alafasy_128kbps", ar: "مشاري راشد العفاسي", src: "quran", path: "Alafasy/mp3/", timings: 7 },
  { id: "Ali_Hajjaj_AlSuesy_128kbps", ar: "علي حجاج السويسي", src: "ea" },
  { id: "Ali_Jaber_64kbps", aligned: true, ar: "علي جابر", src: "ea" },
  { id: "Ayman_Sowaid_64kbps", aligned: true, ar: "أيمن سويد", style: "تعليم", src: "ea" },
  { id: "Fares_Abbad_64kbps", aligned: true, ar: "فارس عباد", src: "ea" },
  { id: "Ghamadi_40kbps", aligned: true, ar: "سعد الغامدي", src: "ea" },
  { id: "Hani_Rifai_192kbps", ar: "هاني الرفاعي", src: "quran", path: "Rifai/mp3/", timings: 5 },
  { id: "Hudhaify_128kbps", aligned: true, ar: "علي الحذيفي", src: "ea" },
  { id: "Husary_128kbps", ar: "محمود خليل الحصري", style: "مرتل", src: "quran", path: "https://mirrors.quranicaudio.com/everyayah/Husary_64kbps/", timings: 6 },
  { id: "Husary_128kbps_Mujawwad", ar: "محمود خليل الحصري", style: "مجود", src: "ea" },
  { id: "Husary_Muallim_128kbps", ar: "محمود خليل الحصري", style: "معلم", src: "quran", path: "https://mirrors.quranicaudio.com/everyayah/Husary_Muallim_128kbps/", timings: 12 },
  { id: "Ibrahim_Akhdar_32kbps", aligned: true, ar: "إبراهيم الأخضر", src: "ea" },
  { id: "Karim_Mansoori_40kbps", ar: "كريم منصوري", src: "ea" },
  { id: "Khaalid_Abdullaah_al-Qahtaanee_192kbps", aligned: true, ar: "خالد القحطاني", src: "ea" },
  { id: "MaherAlMuaiqly128kbps", aligned: true, ar: "ماهر المعيقلي", src: "ea" },
  { id: "Minshawy_Mujawwad_192kbps", ar: "محمد صديق المنشاوي", style: "مجود", src: "quran", path: "Minshawi/Mujawwad/mp3/", timings: 8 },
  { id: "Minshawy_Murattal_128kbps", ar: "محمد صديق المنشاوي", style: "مرتل", src: "quran", path: "Minshawi/Murattal/mp3/", timings: 9 },
  { id: "Minshawy_Teacher_128kbps", ar: "محمد صديق المنشاوي", style: "معلم", src: "ea" },
  { id: "Mohammad_al_Tablaway_128kbps", ar: "محمد الطبلاوي", src: "quran", path: "https://mirrors.quranicaudio.com/everyayah/Mohammad_al_Tablaway_128kbps/", timings: 11 },
  { id: "Muhammad_AbdulKareem_128kbps", ar: "محمد عبد الكريم", src: "ea" },
  { id: "Muhammad_Ayyoub_128kbps", aligned: true, ar: "محمد أيوب", src: "ea" },
  { id: "Muhammad_Jibreel_128kbps", aligned: true, ar: "محمد جبريل", src: "ea" },
  { id: "Muhsin_Al_Qasim_192kbps", aligned: true, ar: "محسن القاسم", src: "ea" },
  { id: "Nabil_Rifa3i_48kbps", ar: "نبيل الرفاعي", src: "ea" },
  { id: "Nasser_Alqatami_128kbps", aligned: true, ar: "ناصر القطامي", src: "ea" },
  { id: "Parhizgar_48kbps", ar: "شهريار پرهیزگار", src: "ea" },
  { id: "Sahl_Yassin_128kbps", ar: "سهل ياسين", src: "ea" },
  { id: "Salaah_AbdulRahman_Bukhatir_128kbps", aligned: true, ar: "صلاح بو خاطر", src: "ea" },
  { id: "Salah_Al_Budair_128kbps", aligned: true, ar: "صلاح البدير", src: "ea" },
  { id: "Saood_ash-Shuraym_128kbps", ar: "سعود الشريم", src: "quran", path: "Shuraym/mp3/", timings: 10 },
  { id: "Yaser_Salamah_128kbps", ar: "ياسر سلامة", src: "ea" },
  { id: "Yasser_Ad-Dussary_128kbps", ar: "ياسر الدوسري", src: "ea" },
  { id: "aziz_alili_128kbps", ar: "عزيز عليلي", src: "ea" },
  { id: "khalefa_al_tunaiji_64kbps", ar: "خليفة الطنيجي", src: "ea" },
  { id: "mahmoud_ali_al_banna_32kbps", ar: "محمود علي البنا", src: "ea" },
];

const BY_ID = new Map(RECITERS.map((reciter) => [reciter.id, reciter]));

const QURAN_AUDIO_BASE = "https://verses.quran.com/";
const EVERYAYAH_BASE = "https://everyayah.com/data/";

export function reciterById(reciterId) {
  return BY_ID.get(reciterId) || RECITERS[0];
}

export function reciterLabel(reciter) {
  return reciter.style ? `${reciter.ar} (${reciter.style})` : reciter.ar;
}

// "exact" is quran.com's own per-word segments, measured on the file the app plays.
// "aligned" is a Whisper + forced-alignment dataset (credited in the app's sources list).
export function timingKind(reciterId) {
  const reciter = reciterById(reciterId);
  if (reciter.timings) return "exact";
  if (reciter.aligned) return "aligned";
  return "estimated";
}

export function hasWordTimings(reciterId) {
  return timingKind(reciterId) !== "estimated";
}

export function exactReciterCount() {
  return RECITERS.filter((reciter) => reciter.timings).length;
}

export function alignedReciterCount() {
  return RECITERS.filter((reciter) => reciter.aligned).length;
}

const alignedCache = new Map();

// Aligned timings ship as one file per reciter: {surah: {ayah: [wordStartMs..., endMs]}},
// times relative to that ayah's own audio file.
async function loadAlignedTimings(surah, reciter) {
  const key = "aligned:" + reciter.id;
  let table = alignedCache.get(key);
  if (table === undefined) {
    try {
      const response = await fetch(`data/word-timings/${encodeURIComponent(reciter.id)}.json`, { cache: "force-cache" });
      table = response.ok ? await response.json() : null;
    } catch (err) {
      table = null;
    }
    alignedCache.set(key, table);
  }
  if (!table) return null;
  const ayahs = table[String(surah)];
  if (!ayahs) return new Map();
  const map = new Map();
  for (const [ayah, marks] of Object.entries(ayahs)) {
    if (!marks || marks.length < 2) continue;
    const starts = marks.slice(0, -1);
    const end = marks[marks.length - 1];
    map.set(`${surah}:${ayah}`, {
      timestamp_from: 0,
      timestamp_to: end,
      fileRelative: true,
      segments: starts.map((start, i) => [i + 1, start, i + 1 < starts.length ? starts[i + 1] : end])
    });
  }
  return map;
}

const TIMINGS_BASE = "https://api.qurancdn.com/api/qdc/audio/reciters/";
const timingsCache = new Map();

// Word-level timings for one surah: verse_key -> { from, to, segments: [[wordIndex, startMs, endMs], ...] }
export async function loadVerseTimings(surah, reciterId) {
  const reciter = reciterById(reciterId);
  if (!reciter.timings && reciter.aligned) return loadAlignedTimings(surah, reciter);
  const id = reciter.timings;
  if (!id) return null;
  const key = id + ":" + surah;
  if (timingsCache.has(key)) return timingsCache.get(key);
  const url = `${TIMINGS_BASE}${id}/audio_files?chapter=${surah}&segments=true`;
  try {
    let response = null;
    if ("caches" in window) {
      const cache = await caches.open("quran-timings-v1");
      response = await cache.match(url);
      if (!response) {
        const network = await fetch(url, { mode: "cors", credentials: "omit" });
        if (!network.ok) throw new Error("TIMINGS_HTTP_" + network.status);
        await cache.put(url, network.clone());
        response = network;
      }
    } else {
      response = await fetch(url, { mode: "cors", credentials: "omit" });
      if (!response.ok) throw new Error("TIMINGS_HTTP_" + response.status);
    }
    const payload = await response.json();
    const file = (payload.audio_files || [])[0];
    const map = new Map();
    for (const verse of (file && file.verse_timings) || []) {
      if (verse && verse.verse_key && verse.segments && verse.segments.length) {
        map.set(verse.verse_key, verse);
      }
    }
    timingsCache.set(key, map);
    return map;
  } catch (err) {
    timingsCache.set(key, null);
    return null;
  }
}

function pad3(n) {
  return String(n).padStart(3, "0");
}

export function audioUrl(reciterId, surah, ayah) {
  const reciter = reciterById(reciterId);
  const file = `${pad3(surah)}${pad3(ayah)}.mp3`;
  if (reciter.src === "quran") {
    const base = reciter.path.startsWith("http") ? reciter.path : QURAN_AUDIO_BASE + reciter.path;
    return base + file;
  }
  return `${EVERYAYAH_BASE}${encodeURIComponent(reciter.id)}/${file}`;
}

let indexPromise = null;

export function loadSurahIndex() {
  if (!indexPromise) {
    indexPromise = fetch("data/surahs.json", { cache: "force-cache" }).then((r) => {
      if (!r.ok) throw new Error("INDEX_FETCH");
      return r.json();
    });
  }
  return indexPromise;
}

const surahCache = new Map();

export function loadSurah(number) {
  const key = Number(number);
  if (surahCache.has(key)) return Promise.resolve(surahCache.get(key));
  const file = `data/surah-${pad3(key)}.json`;
  return fetch(file, { cache: "force-cache" })
    .then((r) => {
      if (!r.ok) throw new Error("SURAH_FETCH");
      return r.json();
    })
    .then((data) => {
      surahCache.set(key, data);
      return data;
    });
}
