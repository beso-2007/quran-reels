// Static data + loaders. Everything is fetched from this app's own origin.

export const RECITERS = [
  { id: "Minshawy_Murattal_128kbps", ar: "محمد صديق المنشاوي (مرتل)" },
  { id: "Minshawy_Mujawwad_192kbps", ar: "محمد صديق المنشاوي (مجود)" },
  { id: "Abdul_Basit_Murattal_192kbps", ar: "عبد الباسط عبد الصمد (مرتل)" },
  { id: "Abdul_Basit_Mujawwad_128kbps", ar: "عبد الباسط عبد الصمد (مجود)" },
  { id: "Yasser_Ad-Dussary_128kbps", ar: "ياسر الدوسري" },
  { id: "Husary_128kbps", ar: "محمود خليل الحصري" },
  { id: "Husary_Muallim_128kbps", ar: "الحصري (المعلّم)" },
  { id: "Abdurrahmaan_As-Sudais_192kbps", ar: "عبد الرحمن السديس" },
  { id: "Saood_ash-Shuraym_128kbps", ar: "سعود الشريم" },
  { id: "MaherAlMuaiqly128kbps", ar: "ماهر المعيقلي" },
  { id: "Alafasy_128kbps", ar: "مشاري العفاسي" },
  { id: "Muhammad_Ayyoub_128kbps", ar: "محمد أيوب" },
  { id: "Hudhaify_128kbps", ar: "علي الحذيفي" },
  { id: "Abu_Bakr_Ash-Shaatree_128kbps", ar: "أبو بكر الشاطري" },
  { id: "Nasser_Alqatami_128kbps", ar: "ناصر القطامي" },
  { id: "Hani_Rifai_192kbps", ar: "هاني الرفاعي" },
  { id: "Mohammad_al_Tablaway_128kbps", ar: "محمد الطبلاوي" },
  { id: "Ahmed_ibn_Ali_al-Ajamy_128kbps_ketaballah.net", ar: "أحمد العجمي" },
  { id: "Salaah_AbdulRahman_Bukhatir_128kbps", ar: "صلاح بخاطر" },
  { id: "Muhammad_Jibreel_128kbps", ar: "محمد جبريل" },
  { id: "Abdullaah_3awwaad_Al-Juhaynee_128kbps", ar: "عبد الله الجهني" },
  { id: "Ghamadi_40kbps", ar: "سعد الغامدي" },
  { id: "Ali_Jaber_64kbps", ar: "علي جابر" },
  { id: "Ayman_Sowaid_64kbps", ar: "أيمن سويد (تعليم)" },
  { id: "Fares_Abbad_64kbps", ar: "فارس عباد" }
];

const AUDIO_BASE = "https://everyayah.com/data/";

// Reciters that exist on quran.com's word-timing API (recitation id). The audio still comes
// from everyayah; only the word boundaries come from here.
export const WORD_TIMING_IDS = {
  "Minshawy_Murattal_128kbps": 9,
  "Minshawy_Mujawwad_192kbps": 8,
  "Abdul_Basit_Murattal_192kbps": 2,
  "Abdul_Basit_Mujawwad_128kbps": 1,
  "Husary_128kbps": 6,
  "Husary_Muallim_128kbps": 12,
  "Abdurrahmaan_As-Sudais_192kbps": 3,
  "Saood_ash-Shuraym_128kbps": 10,
  "Alafasy_128kbps": 7,
  "Abu_Bakr_Ash-Shaatree_128kbps": 4,
  "Hani_Rifai_192kbps": 5,
  "Mohammad_al_Tablaway_128kbps": 11,
};

// The per-verse audio the word timings were measured on. Same recordings as everyayah for
// most of these, but served by quran.com, so the segments line up by construction.
const QURAN_AUDIO_BASE = "https://verses.quran.com/";
const QURAN_AUDIO_PATHS = {
  "Abdul_Basit_Mujawwad_128kbps": "AbdulBaset/Mujawwad/mp3/",
  "Abdul_Basit_Murattal_192kbps": "AbdulBaset/Murattal/mp3/",
  "Abdurrahmaan_As-Sudais_192kbps": "Sudais/mp3/",
  "Abu_Bakr_Ash-Shaatree_128kbps": "Shatri/mp3/",
  "Hani_Rifai_192kbps": "Rifai/mp3/",
  "Husary_128kbps": "https://mirrors.quranicaudio.com/everyayah/Husary_64kbps/",
  "Alafasy_128kbps": "Alafasy/mp3/",
  "Minshawy_Mujawwad_192kbps": "Minshawi/Mujawwad/mp3/",
  "Minshawy_Murattal_128kbps": "Minshawi/Murattal/mp3/",
  "Saood_ash-Shuraym_128kbps": "Shuraym/mp3/",
  "Mohammad_al_Tablaway_128kbps": "https://mirrors.quranicaudio.com/everyayah/Mohammad_al_Tablaway_128kbps/",
  "Husary_Muallim_128kbps": "https://mirrors.quranicaudio.com/everyayah/Husary_Muallim_128kbps/"
};

export function hasWordTimings(reciterId) {
  return Boolean(WORD_TIMING_IDS[reciterId]);
}

const TIMINGS_BASE = "https://api.qurancdn.com/api/qdc/audio/reciters/";
const timingsCache = new Map();

// Word-level timings for one surah: verse_key -> { from, to, segments: [[wordIndex, startMs, endMs], ...] }
export async function loadVerseTimings(surah, reciterId) {
  const id = WORD_TIMING_IDS[reciterId];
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
  const path = QURAN_AUDIO_PATHS[reciterId];
  if (path) {
    const base = path.startsWith("http") ? path : QURAN_AUDIO_BASE + path;
    return `${base}${pad3(surah)}${pad3(ayah)}.mp3`;
  }
  return `${AUDIO_BASE}${reciterId}/${pad3(surah)}${pad3(ayah)}.mp3`;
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
