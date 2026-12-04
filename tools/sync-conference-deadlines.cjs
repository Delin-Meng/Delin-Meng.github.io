const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { parse } = require("yaml");

const source = process.argv[2];
if (!source) throw new Error("Pass the path to a checkout of ccfddl/ccf-deadlines.");

const site = path.resolve(__dirname, "..");
const catalog = fs.readFileSync(path.join(site, "conferences-data.js"), "utf8");
const categories = vm.runInNewContext(`${catalog}\nconferenceCategories`);
const fields = ["DS", "NW", "SC", "SE", "DB", "CT", "CG", "AI", "HI", "MX"];
const sourceBase = "https://github.com/ccfddl/ccf-deadlines/blob/main/conference/";
const pacific = new Intl.DateTimeFormat("en-GB", {
  timeZone: "America/Los_Angeles",
  timeZoneName: "longOffset",
});

function normalize(value) {
  return value?.toLowerCase().replace(/[^a-z0-9]/g, "") || "";
}

function dblpKey(value) {
  const slug = value?.match(/\/db\/conf\/([^/?#]+)/)?.[1] || value;
  return slug && /^[\w.-]+$/.test(slug) ? slug.toLowerCase() : "";
}

function deadlineInstant(local, zone) {
  if (local == null || local === "TBD") return null;
  if (typeof local !== "string" || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(local)) {
    throw new Error(`Unsupported deadline format: ${local}`);
  }
  const iso = local.replace(" ", "T");
  const nominal = Date.parse(`${iso}Z`);
  if (!Number.isFinite(nominal) || new Date(nominal).toISOString().slice(0, 19) !== iso) {
    throw new Error(`Invalid deadline: ${local}`);
  }
  if (zone === "PT") {
    // Resolve Pacific DST using candidate UTC instants. Reject ambiguous or skipped clock times.
    const candidates = ["-07:00", "-08:00"].filter(offset => {
      const instant = new Date(`${iso}${offset}`);
      return pacific.formatToParts(instant).find(part => part.type === "timeZoneName").value === `GMT${offset}`;
    });
    if (candidates.length !== 1) throw new Error(`Ambiguous or invalid Pacific time: ${local}`);
    return new Date(`${iso}${candidates[0]}`).toISOString();
  }
  const offset = zone === "AoE" ? -12 : zone === "UTC" ? 0 : /^UTC([+-]\d{1,2})$/.exec(zone)?.[1];
  if (offset == null || Math.abs(Number(offset)) > 12) throw new Error(`Unsupported timezone: ${zone}`);
  return new Date(nominal - Number(offset) * 3_600_000).toISOString();
}

function matchConference(entries, abbr, url) {
  const slug = dblpKey(url);
  const byDblp = slug ? entries.filter(({ dblp }) => dblpKey(dblp) === slug) : [];
  if (byDblp.length === 1) return byDblp[0];
  const title = normalize(abbr?.split(/[（(]/)[0]);
  const byTitle = (byDblp.length ? byDblp : entries).filter(entry => title && normalize(entry.title) === title);
  return byTitle.length === 1 ? byTitle[0] : null;
}

const now = new Date();
const cutoff = `${now.getUTCFullYear() - 1}-01-01`;
const deadlines = {};
const events = {};

function publishedText(value) {
  return typeof value === "string" && !/^(?:tbd|tba|unknown|n\/a)$/i.test(value.trim())
    ? value.trim() || null
    : null;
}

const locationAbbreviations = new Set(["USA", "UAE", "SAR", "PRC", "ROC", "DPRK", "NYC", "KIT", "VIECON"]);

const chineseCityProvinces = new Map(Object.entries({
  Anhui: ["Hefei", "Huangshan", "Wuhu"],
  Fujian: ["Fuzhou", "Quanzhou", "Xiamen"],
  Gansu: ["Lanzhou"],
  Guangdong: ["Dongguan", "Foshan", "Guangzhou", "Hengqin", "Shantou", "Shenzhen", "Zhuhai"],
  Guangxi: ["Guilin", "Nanning"],
  Guizhou: ["Guiyang"],
  Hainan: ["Haikou", "Hainan Island", "Sanya"],
  Hebei: ["Qinhuangdao", "Shijiazhuang"],
  Heilongjiang: ["Harbin"],
  Henan: ["Kaifeng", "Luoyang", "Zhengzhou"],
  Hubei: ["Wuhan", "Yichang"],
  Hunan: ["Changsha", "Xiangtan"],
  "Inner Mongolia": ["Hohhot"],
  Jiangsu: ["Nanjing", "Nantong", "Suzhou", "Wuxi", "Xuzhou", "Yangzhou", "Zhenjiang"],
  Jiangxi: ["Nanchang"],
  Jilin: ["Changchun"],
  Liaoning: ["Dalian", "Shenyang"],
  Ningxia: ["Yinchuan"],
  Qinghai: ["Xining"],
  Shaanxi: ["Xi'an", "Xi’an", "Xian"],
  Shandong: ["Jinan", "Qingdao", "Weihai", "Yantai"],
  Shanxi: ["Taiyuan"],
  Sichuan: ["Chengdu", "Mianyang"],
  Taiwan: ["Chiayi", "Hsinchu", "Kaohsiung", "Keelung", "New Taipei", "Taichung", "Tainan", "Taipei", "Taoyuan"],
  Tibet: ["Lhasa"],
  Xinjiang: ["Urumchi", "Urumqi", "Ürümqi"],
  Yunnan: ["Dali", "Kunming"],
  Zhejiang: ["Haining", "Hangzhou", "Jiaxing", "Jinhua", "Ningbo", "Shaoxing", "Wenzhou", "Wuzhen"],
}).flatMap(([province, cities]) => cities.map(city => [city.toLowerCase(), province])));

function conferenceLocation(value) {
  const place = publishedText(value);
  if (!place) return null;

  return place
    .replace(/，/g, ",")
    .replace(/\bTaiwan(?:\s+Province)?\b(?:,\s*China\b)?/gi, "Taiwan, China")
    .replace(/\b(?:South[\s-]+Korea|Republic\s+of\s+Korea)\b/gi, "Republic of Korea")
    .replace(/\b(Hong\s+Kong|Maca[ou])\b(?:[\s,]+(?:SAR\b|Special Administrative Region\b))*/gi,
      (_, region) => {
        const spelling = region.toLowerCase();
        if (spelling.startsWith("hong")) return "Hong Kong SAR";
        return spelling === "macau" ? "Macau SAR" : "Macao SAR";
      })
    .replace(/(?<![\p{L}\p{M}])\p{Lu}{3,}(?![\p{L}\p{M}])/gu, word =>
      locationAbbreviations.has(word) ? word : word[0] + word.slice(1).toLowerCase())
    .replace(/\b(?:P\.?\s*R\.?\s+China|PRC)\b/gi, "China")
    .replace(/^[^,;()/]+$/u, locality =>
      chineseCityProvinces.has(locality.toLowerCase()) ? `${locality}, China` : locality)
    .replace(/([\p{L}\p{M}'’]+(?: [\p{L}\p{M}'’]+)*),\s*China\b/giu, (location, locality) => {
      const words = locality.toLowerCase().split(" ");
      for (let start = 0; start < words.length; start++) {
        const province = chineseCityProvinces.get(words.slice(start).join(" "));
        if (province) return `${locality}, ${province}, China`;
      }
      return location;
    })
    .replace(/\bSan Jose,\s*CA$/i, "San Jose, California, USA")
    .replace(/,\s*(California|Colorado|Utah)$/i, ", $1, USA")
    .replace(/,\s*Scotland$/i, ", Scotland, UK")
    .replace(/^Mexico City$/i, "Mexico City, Mexico")
    .replace(/,\s*United State$/i, ", USA");
}

function eventEnd(date, year) {
  const months = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
  const range = [...(date || "").matchAll(/\b(Jan\w*|Feb\w*|Mar\w*|Apr\w*|May|Jun\w*|Jul\w*|Aug\w*|Sep\w*|Oct\w*|Nov\w*|Dec\w*)\.?\s+(\d{1,2})(?:\s*[-–—]\s*(\d{1,2}))?(?!\d)/gi)];
  const last = range.at(-1);
  if (!last) return null;
  const month = months.findIndex(value => value.toLowerCase() === last[1].slice(0, 3).toLowerCase());
  const end = Date.UTC(year, month, Number(last[3] || last[2]));
  return new Date(end).getUTCMonth() === month ? end + 36 * 3_600_000 : null;
}

let matched = 0;
for (const [index, category] of categories.entries()) {
  const code = fields[index];
  const directory = path.join(source, "conference", code);
  const entries = fs.readdirSync(directory).sort().filter(file => /\.ya?ml$/.test(file)).flatMap(file => {
    const contents = fs.readFileSync(path.join(directory, file), "utf8");
    return parse(contents).map(entry => ({ ...entry, source: `${sourceBase}${code}/${file}` }));
  });
  for (const [abbr, name, , url] of [...category.A, ...category.B, ...category.C]) {
    const entry = matchConference(entries, abbr, url);
    if (!entry) continue;
    matched++;
    const venueKey = JSON.stringify([category.field, abbr || name]);
    const rounds = [];
    const upcomingEvents = [];
    for (const { year, link, place, date, timezone, timeline } of entry.confs || []) {
      const event = {
        year,
        place: conferenceLocation(place),
        eventDates: publishedText(date),
        website: typeof link === "string" && /^https?:\/\//i.test(link) ? link : null,
        source: entry.source,
      };
      if (Number.isInteger(year) && year >= now.getUTCFullYear() && (event.place || event.eventDates)) {
        const end = eventEnd(event.eventDates, year);
        if (end ? end >= now.getTime() : year > now.getUTCFullYear()) {
          upcomingEvents.push({ ...event, endsAt: end ? new Date(end).toISOString() : null });
        }
      }
      if (!Array.isArray(timeline)) continue;
      for (const { deadline, abstract_deadline: abstract, comment } of timeline) {
        if (![deadline, abstract].some(value => typeof value === "string" && /^\d{4}-/.test(value) && value >= cutoff)) continue;
        const submissionUtc = deadlineInstant(deadline, timezone);
        const abstractUtc = deadlineInstant(abstract, timezone);
        if (!submissionUtc && !abstractUtc) continue;
        if (![submissionUtc, abstractUtc].some(value => value && Date.parse(value) >= now.getTime())) continue;
        rounds.push({
          ...event,
          timezone,
          submission: submissionUtc ? { local: deadline, utc: submissionUtc } : null,
          abstract: abstractUtc ? { local: abstract, utc: abstractUtc } : null,
          comment: typeof comment === "string" ? comment : null,
        });
      }
    }
    if (rounds.length) deadlines[venueKey] = rounds;
    if (upcomingEvents.length) {
      events[venueKey] = upcomingEvents.sort((a, b) => a.year - b.year ||
        (Date.parse(a.endsAt) || Infinity) - (Date.parse(b.endsAt) || Infinity));
    }
  }
}

if (!matched || !Object.keys(deadlines).length) throw new Error("No deadline records matched the CCF directory.");
const output = path.join(site, "conference-deadlines.json");
fs.writeFileSync(output, JSON.stringify({ syncedAt: now.toISOString(), deadlines, events }, null, 2) + "\n");
console.log(`Matched ${matched} conferences and wrote upcoming dates for ${Object.keys(deadlines).length}.`);
