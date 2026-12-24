export interface City { name: string; state: string; lat: number; lng: number }

export const CITIES: City[] = [
  { name: "Delhi", state: "Delhi", lat: 28.6139, lng: 77.209 },
  { name: "Mumbai", state: "Maharashtra", lat: 19.076, lng: 72.8777 },
  { name: "Bengaluru", state: "Karnataka", lat: 12.9716, lng: 77.5946 },
  { name: "Chennai", state: "Tamil Nadu", lat: 13.0827, lng: 80.2707 },
  { name: "Hyderabad", state: "Telangana", lat: 17.385, lng: 78.4867 },
  { name: "Kolkata", state: "West Bengal", lat: 22.5726, lng: 88.3639 },
  { name: "Pune", state: "Maharashtra", lat: 18.5204, lng: 73.8567 },
  { name: "Ahmedabad", state: "Gujarat", lat: 23.0225, lng: 72.5714 },
  { name: "Jaipur", state: "Rajasthan", lat: 26.9124, lng: 75.7873 },
  { name: "Lucknow", state: "Uttar Pradesh", lat: 26.8467, lng: 80.9462 },
  { name: "Kochi", state: "Kerala", lat: 9.9312, lng: 76.2673 },
  { name: "Coimbatore", state: "Tamil Nadu", lat: 11.0168, lng: 76.9558 },
  { name: "Indore", state: "Madhya Pradesh", lat: 22.7196, lng: 75.8577 },
  { name: "Surat", state: "Gujarat", lat: 21.1702, lng: 72.8311 },
  { name: "Nagpur", state: "Maharashtra", lat: 21.1458, lng: 79.0882 },
  { name: "Patna", state: "Bihar", lat: 25.5941, lng: 85.1376 },
  { name: "Bhopal", state: "Madhya Pradesh", lat: 23.2599, lng: 77.4126 },
  { name: "Visakhapatnam", state: "Andhra Pradesh", lat: 17.6868, lng: 83.2185 },
  { name: "Chandigarh", state: "Chandigarh", lat: 30.7333, lng: 76.7794 },
  { name: "Guwahati", state: "Assam", lat: 26.1445, lng: 91.7362 },
  { name: "Bhubaneswar", state: "Odisha", lat: 20.2961, lng: 85.8245 },
  { name: "Thiruvananthapuram", state: "Kerala", lat: 8.5241, lng: 76.9366 },
  { name: "Madurai", state: "Tamil Nadu", lat: 9.9252, lng: 78.1198 },
  { name: "Mysuru", state: "Karnataka", lat: 12.2958, lng: 76.6394 },
  { name: "Vijayawada", state: "Andhra Pradesh", lat: 16.5062, lng: 80.648 },
  { name: "Kanpur", state: "Uttar Pradesh", lat: 26.4499, lng: 80.3319 },
  { name: "Vadodara", state: "Gujarat", lat: 22.3072, lng: 73.1812 },
  { name: "Rajkot", state: "Gujarat", lat: 22.3039, lng: 70.8022 },
  { name: "Nashik", state: "Maharashtra", lat: 19.9975, lng: 73.7898 },
  { name: "Agra", state: "Uttar Pradesh", lat: 27.1767, lng: 78.0081 },
  { name: "Varanasi", state: "Uttar Pradesh", lat: 25.3176, lng: 82.9739 },
  { name: "Ludhiana", state: "Punjab", lat: 30.901, lng: 75.8573 },
  { name: "Amritsar", state: "Punjab", lat: 31.634, lng: 74.8723 },
  { name: "Dehradun", state: "Uttarakhand", lat: 30.3165, lng: 78.0322 },
  { name: "Ranchi", state: "Jharkhand", lat: 23.3441, lng: 85.3096 },
  { name: "Raipur", state: "Chhattisgarh", lat: 21.2514, lng: 81.6296 },
  { name: "Gurugram", state: "Haryana", lat: 28.4595, lng: 77.0266 },
  { name: "Noida", state: "Uttar Pradesh", lat: 28.5355, lng: 77.391 },
  { name: "Mangaluru", state: "Karnataka", lat: 12.9141, lng: 74.856 },
  { name: "Hubballi", state: "Karnataka", lat: 15.3647, lng: 75.124 },
];

const ALIASES: Record<string, string> = {
  bangalore: "Bengaluru", bombay: "Mumbai", madras: "Chennai", calcutta: "Kolkata",
  "new delhi": "Delhi", vizag: "Visakhapatnam", trivandrum: "Thiruvananthapuram",
  cochin: "Kochi", mysore: "Mysuru", gurgaon: "Gurugram", mangalore: "Mangaluru",
  // Courier facility / suburb names -> their city.
  "navi mumbai": "Mumbai", nerul: "Mumbai", vashi: "Mumbai",
  belapur: "Mumbai", kharghar: "Mumbai", panvel: "Mumbai", thane: "Mumbai",
  andheri: "Mumbai", bandra: "Mumbai", borivali: "Mumbai", dadar: "Mumbai",
  kurla: "Mumbai", powai: "Mumbai", bhiwandi: "Mumbai", kalyan: "Mumbai",
  whitefield: "Bengaluru", "electronic city": "Bengaluru",
  hinjewadi: "Pune", wakad: "Pune", pimpri: "Pune",
  "salt lake": "Kolkata", "anna nagar": "Chennai", velachery: "Chennai",
  gachibowli: "Hyderabad", "hitech city": "Hyderabad",
  secunderabad: "Hyderabad", "greater noida": "Noida",
  faridabad: "Delhi", ghaziabad: "Delhi",
};

/**
 * Find a known city anywhere in a courier location string. Facility names
 * like "Mumbai_Nerul_C (Maharashtra)" or "BLR-HUB/DC" are split on
 * _/-/comma/parens first, then whole tokens/phrases are matched
 * (facility suffixes C/HUB/DC simply don't match). Earliest match wins.
 */
export function findCity(name?: string | null): City | undefined {
  if (!name) return undefined;
  const text = ` ${name.toLowerCase().replace(/[^a-z]+/g, " ").trim()} `;
  let best: { pos: number; len: number; city: City } | undefined;
  for (const city of CITIES) {
    const names = [city.name.toLowerCase(),
      ...Object.entries(ALIASES).filter(([, n]) => n === city.name).map(([a]) => a)];
    for (const n of names) {
      const pos = text.indexOf(` ${n} `);
      if (pos >= 0 && (!best || pos < best.pos
          || (pos === best.pos && n.length > best.len))) {
        best = { pos, len: n.length, city };
      }
    }
  }
  return best?.city;
}

export function searchCities(q: string, limit = 8): City[] {
  const query = q.trim().toLowerCase();
  if (!query) return CITIES.slice(0, limit);
  return CITIES.filter((c) =>
    c.name.toLowerCase().includes(query) || c.state.toLowerCase().includes(query)
    || Object.entries(ALIASES).some(([a, n]) => a.includes(query) && n === c.name),
  ).slice(0, limit);
}

/** Great-circle distance in km. */
export function distanceKm(a: City, b: City): number {
  const R = 6371, rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

/** Rough road ETA: ~450 km/day for surface courier, same-day under 80 km. */
export function etaEstimate(a?: City, b?: City): string | null {
  if (!a || !b) return null;
  const km = distanceKm(a, b);
  if (km < 80) return "Same day / tomorrow";
  const days = Math.max(1, Math.ceil(km / 450));
  return days === 1 ? "~1 day" : `~${days} days`;
}
