/** Lugares reais por perto, sem chave: OpenStreetMap (Overpass e, de reserva, Nominatim). */
import { logError } from './logger.js';
import { geocodeCity } from './weather.js';

export const PLACE_KINDS = [
  { id: 'comer', label: 'Restaurantes', ico: 'utensils', term: 'restaurante', tags: ['["amenity"="restaurant"]'] },
  { id: 'cafe', label: 'Cafés', ico: 'coffee', term: 'café', tags: ['["amenity"="cafe"]', '["shop"~"bakery|pastry"]'] },
  { id: 'parque', label: 'Parques', ico: 'trees', term: 'parque', tags: ['["leisure"~"park|garden|nature_reserve"]'] },
  { id: 'cultura', label: 'Cultura', ico: 'book', term: 'museu', tags: ['["tourism"~"museum|gallery"]', '["amenity"~"theatre|cinema|arts_centre"]'] },
  { id: 'passeio', label: 'Passeios', ico: 'camera', term: 'mirante', tags: ['["tourism"~"attraction|viewpoint|zoo|theme_park"]'] },
  { id: 'bar', label: 'Bares', ico: 'music', term: 'bar', tags: ['["amenity"~"^(bar|pub|biergarten)$"]'] },
  { id: 'presente', label: 'Presentes', ico: 'heart', term: 'loja de presentes', tags: ['["shop"~"gift|books|florist|toys|jewelry|chocolate|perfumery"]'] },
  { id: 'hotel', label: 'Hospedagem', ico: 'home', term: 'pousada', tags: ['["tourism"~"hotel|guest_house|hostel"]'] }
];

const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const RADIUS_M = 7000;

export function buildOverpassQuery(kind, { lat, lon }) {
  const parts = kind.tags.map((t) => `nwr${t}["name"](around:${RADIUS_M},${lat},${lon});`).join('');
  return `[out:json][timeout:20];(${parts});out center 80;`;
}

async function getJson(url, opts = {}, ms = 22000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { ...opts, signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/** Lugares com mais informação cadastrada (site, horário, telefone) vêm primeiro. */
export function mapOverpass(elements, city) {
  const seen = new Set();
  return (elements || []).map((el) => {
    const t = el.tags || {};
    const score = ['website', 'opening_hours', 'phone', 'wikidata', 'addr:street'].filter((k) => t[k] || t[`contact:${k}`]).length;
    return {
      name: t.name || '',
      address: [[t['addr:street'], t['addr:housenumber']].filter(Boolean).join(', '), t['addr:suburb'], city].filter(Boolean).join(' · '),
      hours: t.opening_hours || '',
      detail: String(t.cuisine || '').replace(/[;_]/g, ' '),
      score
    };
  }).filter((p) => {
    const key = p.name.toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).sort((a, b) => b.score - a.score).slice(0, 10);
}

async function searchNominatim(term, geo) {
  const d = 0.12;
  const box = [geo.lon - d, geo.lat + d, geo.lon + d, geo.lat - d].join(',');
  const rows = await getJson(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(term)}&viewbox=${box}&bounded=1&format=json&addressdetails=1&limit=10&accept-language=pt-BR`);
  return (Array.isArray(rows) ? rows : []).map((r) => {
    const a = r.address || {};
    return { name: r.name || String(r.display_name || '').split(',')[0], address: [a.road, a.suburb || a.neighbourhood, geo.name].filter(Boolean).join(' · '), hours: '', detail: '' };
  }).filter((p) => p.name);
}

/** `query` livre procura pelo nome/termo; sem ela, lista a categoria escolhida. */
export async function searchPlaces({ city, kindId, query = '' }) {
  if (!String(city || '').trim()) throw new Error('Informe a cidade para buscar lugares.');
  const geo = await geocodeCity(city);
  const kind = PLACE_KINDS.find((k) => k.id === kindId) || PLACE_KINDS[0];
  const free = String(query).trim();

  if (!free) {
    for (const base of OVERPASS) {
      try {
        const data = await getJson(`${base}?data=${encodeURIComponent(buildOverpassQuery(kind, geo))}`);
        const list = mapOverpass(data.elements, geo.name);
        if (list.length) return list;
      } catch (err) { logError('places.js:overpass', err); }
    }
  }
  const list = await searchNominatim(free || kind.term, geo);
  if (!list.length) throw new Error('Nenhum lugar encontrado. Tente outro tipo ou outra palavra.');
  return list;
}
