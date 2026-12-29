// People type their country freely, so "US", "usa" and "United States" all become the code "US".
const LANGUAGES = ["en", "es", "fr", "de", "pt", "it", "nl", "sv", "cs", "tr"];
const OTHER_NAMES = {
  usa: "US",
  unitedstatesofamerica: "US",
  england: "GB",
  englandunitedkingdom: "GB",
  scotland: "GB",
  wales: "GB",
  czechrepublic: "CZ",
  ceskarepublika: "CZ",
  turkey: "TR",
  hongkong: "HK",
  hksar: "HK",
  macau: "MO",
  therepublicofserbia: "RS",
  egy: "EG",
  egypr: "EG",
};

const english = new Intl.DisplayNames("en", { type: "region", fallback: "none" });
const codes = new Map(Object.entries(OTHER_NAMES));

const letters = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
const regions = letters.flatMap((first) => letters.map((second) => first + second)).filter(isCurrentRegion);
for (const language of LANGUAGES) {
  const names = new Intl.DisplayNames(language, { type: "region", fallback: "none" });
  for (const region of regions) {
    const key = plain(names.of(region) || "");
    if (key && !codes.has(key)) codes.set(key, region);
  }
}

export function countryCode(value) {
  const written = value.trim();
  if (/^[a-z]{2}$/i.test(written)) {
    const region = new Intl.Locale(`und-${written}`).region;
    return regions.includes(region) ? region : "";
  }
  return codes.get(plain(written)) || "";
}

export function countryName(code) {
  return english.of(code) || code;
}

// Leaves out retired codes, such as UK for GB, and codes that aren't places.
function isCurrentRegion(code) {
  const isPlace = !/^(EU|EZ|UN|XA|XB|ZZ)$/.test(code);
  return isPlace && Boolean(english.of(code)) && new Intl.Locale(`und-${code}`).region === code;
}

function plain(name) {
  return name
    .normalize("NFD")
    .toLowerCase()
    .replace(/[^\p{L}]/gu, "");
}
