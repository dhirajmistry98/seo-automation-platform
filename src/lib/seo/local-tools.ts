/** Free local SEO helpers: review links, local keyword phrases and LocalBusiness markup. */
export const MAX_LISTINGS = 50;
export const MAX_SEEDS = 12;

const clean = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");
export const cleanText = clean;

/** A Google Place ID, as shown by Google's Place ID finder. */
export function reviewLink(placeId: string) {
  const id = placeId.trim();
  return /^[A-Za-z0-9_-]{16,255}$/.test(id) ? `https://search.google.com/local/writereview?placeid=${id}` : null;
}
export const reviewMessage = (business: string, link: string) =>
  `Thank you for choosing ${clean(business, 120) || "us"}. If you have a minute, we would value your honest feedback on Google: ${link}`;

const list = (value: unknown, max: number) => [...new Set((typeof value === "string" ? value.split(/[\n,]/) : []).map((item) => clean(item, 60).toLowerCase()).filter(Boolean))].slice(0, max);

/** "service in city" for every pair, plus "service near me", capped so one run stays quick. */
export function localPhrases(services: unknown, places: unknown) {
  const wanted = list(services, 5), where = list(places, 5);
  const pairs = wanted.flatMap((service) => where.map((place) => `${service} in ${place}`));
  return [...pairs, ...wanted.map((service) => `${service} near me`)].slice(0, MAX_SEEDS);
}

export type MarkupInput = { type: string; name: string; address: string; city: string; region: string; postalCode: string; country: string; phone: string; url: string; latitude: string; longitude: string; opens: string; closes: string; days: string[] };
export const BUSINESS_TYPES = ["LocalBusiness", "ProfessionalService", "Store", "Restaurant", "Dentist", "MedicalClinic", "BeautySalon", "AutoRepair", "RealEstateAgent", "Hotel"];
export const WEEK = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** JSON-LD script ready to paste. Empty fields are left out; "<" is escaped so text cannot end the script tag. */
export function localBusinessMarkup(input: MarkupInput) {
  const filled = (record: Record<string, unknown>) => Object.fromEntries(Object.entries(record).filter(([, value]) => value !== "" && value !== undefined));
  const address = filled({ streetAddress: clean(input.address, 200), addressLocality: clean(input.city, 100), addressRegion: clean(input.region, 100), postalCode: clean(input.postalCode, 20), addressCountry: clean(input.country, 60) });
  const lat = Number(input.latitude), lng = Number(input.longitude);
  const hasGeo = input.latitude.trim() !== "" && input.longitude.trim() !== "" && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  const days = WEEK.filter((day) => input.days.includes(day));
  const time = /^([01]\d|2[0-3]):[0-5]\d$/;
  const data = filled({
    "@context": "https://schema.org",
    "@type": BUSINESS_TYPES.includes(input.type) ? input.type : "LocalBusiness",
    name: clean(input.name, 120),
    url: clean(input.url, 300),
    telephone: clean(input.phone, 40),
    address: Object.keys(address).length ? { "@type": "PostalAddress", ...address } : undefined,
    geo: hasGeo ? { "@type": "GeoCoordinates", latitude: lat, longitude: lng } : undefined,
    openingHoursSpecification: days.length && time.test(input.opens) && time.test(input.closes) ? { "@type": "OpeningHoursSpecification", dayOfWeek: days, opens: input.opens, closes: input.closes } : undefined,
  });
  return `<script type="application/ld+json">\n${JSON.stringify(data, null, 2).replace(/</g, "\\u003c")}\n</script>`;
}
