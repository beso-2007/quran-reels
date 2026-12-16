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

function pad3(n) {
  return String(n).padStart(3, "0");
}

export function audioUrl(reciterId, surah, ayah) {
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
