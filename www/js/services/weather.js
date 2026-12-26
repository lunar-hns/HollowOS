import { logError } from './logger.js';
/**
 * Serviço de Clima, Localização & Eventos do Dia (100% gratuito, sem chave API, CORS aberto).
 * Usa Open-Meteo Forecast API + Open-Meteo Geocoding + Nominatim + BrasilAPI Feriados + Wikipedia OnThisDay.
 */

const geoCache = new Map();
const forecastCache = new Map();

const WMO_LABELS = {
  0: { icon: '☀️', label: 'Céu limpo', outdoorOk: true, tip: 'Clima excelente para atividades ao ar livre.' },
  1: { icon: '🌤️', label: 'Predominantemente limpo', outdoorOk: true, tip: 'Ótimo tempo para passeios externos.' },
  2: { icon: '⛅', label: 'Parcialmente nublado', outdoorOk: true, tip: 'Clima agradável e confortável para sair.' },
  3: { icon: '☁️', label: 'Nublado', outdoorOk: true, tip: 'Sem sol forte — bom para caminhadas e cafés.' },
  45: { icon: '🌫️', label: 'Neblina', outdoorOk: true, tip: 'Visibilidade reduzida; considere deslocamento tranquilo.' },
  48: { icon: '🌫️', label: 'Nevoeiro', outdoorOk: true, tip: 'Atenção no trânsito se for dirigir.' },
  51: { icon: '🌦️', label: 'Garoa leve', outdoorOk: false, tip: 'Leve guarda-chuva ou priorize local coberto.' },
  53: { icon: '🌦️', label: 'Garoa moderada', outdoorOk: false, tip: 'Melhor escolher ambiente interno aconchegante.' },
  55: { icon: '🌧️', label: 'Garoa intensa', outdoorOk: false, tip: 'Prefira plano coberto (café, cinema, restaurante).' },
  61: { icon: '🌧️', label: 'Chuva fraca', outdoorOk: false, tip: 'Leve guarda-chuva e tenha um Plano B coberto.' },
  63: { icon: '🌧️', label: 'Chuva moderada', outdoorOk: false, tip: 'Ative o Plano B coberto e evite áreas abertas.' },
  65: { icon: '⛈️', label: 'Chuva forte', outdoorOk: false, tip: 'Evite passeios abertos — priorize lugar fechado e fácil acesso.' },
  80: { icon: '🌦️', label: 'Pancadas leves', outdoorOk: false, tip: 'Chuva passageira; tenha opção coberta por perto.' },
  81: { icon: '🌧️', label: 'Pancadas moderadas', outdoorOk: false, tip: 'Melhor investir em ambiente coberto.' },
  82: { icon: '⛈️', label: 'Pancadas fortes', outdoorOk: false, tip: 'Alto risco de chuva forte — use o Plano B.' },
  95: { icon: '⛈️', label: 'Trovoadas', outdoorOk: false, tip: 'Tempestade prevista — escolha local seguro e coberto.' },
  96: { icon: '⛈️', label: 'Tempestade com granizo', outdoorOk: false, tip: 'Evite sair para locais abertos neste dia.' },
  99: { icon: '⛈️', label: 'Tempestade severa', outdoorOk: false, tip: 'Considere reagendar ou ficar em local totalmente coberto.' }
};

/* Datas comemorativas & efemérides fixas (offline-first, sempre funciona!) */
const FIXED_BR_DATES = {
  '01-01': ['Confraternização Universal (Feriado Nacional)'],
  '01-25': ['Aniversário de São Paulo'],
  '01-30': ['Dia Nacional das Histórias em Quadrinhos'],
  '02-14': ['Dia de São Valentim (Valentine\'s Day)'],
  '03-08': ['Dia Internacional da Mulher'],
  '03-14': ['Dia do Pi (3,14)'],
  '03-15': ['Dia do Consumidor'],
  '03-20': ['Início do Outono no Hemisfério Sul'],
  '03-22': ['Dia Mundial da Água'],
  '04-01': ['Dia da Mentira'],
  '04-02': ['Dia Mundial de Conscientização do Autismo'],
  '04-07': ['Dia Mundial da Saúde'],
  '04-19': ['Dia dos Povos Indígenas'],
  '04-21': ['Tiradentes (Feriado Nacional)'],
  '04-22': ['Dia da Terra & Descobrimento do Brasil'],
  '04-23': ['Dia Mundial do Livro'],
  '05-01': ['Dia do Trabalhador (Feriado Nacional)'],
  '05-04': ['Star Wars Day (May the 4th)'],
  '05-25': ['Dia do Orgulho Nerd / Dia da Toalha'],
  '06-05': ['Dia Mundial do Meio Ambiente'],
  '06-12': ['Dia dos Namorados (Brasil)'],
  '06-21': ['Início do Inverno no Hemisfério Sul · Dia da Música'],
  '06-24': ['Dia de São João'],
  '07-13': ['Dia Mundial do Rock'],
  '07-20': ['Dia do Amigo'],
  '08-29': ['Dia Internacional do Gamer'],
  '09-07': ['Independência do Brasil (Feriado Nacional)'],
  '09-13': ['Dia do Programador'],
  '09-22': ['Início da Primavera no Hemisfério Sul'],
  '10-01': ['Dia Internacional do Café & da Música'],
  '10-04': ['Dia Mundial dos Animais'],
  '10-10': ['Dia Mundial da Saúde Mental'],
  '10-12': ['Nossa Sra. Aparecida & Dia das Crianças (Feriado Nacional)'],
  '10-15': ['Dia do Professor'],
  '10-31': ['Halloween · Dia do Saci'],
  '11-02': ['Finados (Feriado Nacional)'],
  '11-15': ['Proclamação da República (Feriado Nacional)'],
  '11-20': ['Dia da Consciência Negra (Feriado Nacional)'],
  '12-21': ['Início do Verão no Hemisfério Sul (Solstício)'],
  '12-24': ['Véspera de Natal'],
  '12-25': ['Natal (Feriado Nacional)'],
  '12-31': ['Véspera de Ano Novo (Réveillon)']
};

/** Feriados e datas comemorativas fixas nos próximos `days` dias (offline). */
export function upcomingDates(todayIso, days = 45) {
  const out = [];
  const d = new Date(`${todayIso}T12:00:00`);
  for (let i = 0; i <= days; i++) {
    const mmdd = `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    (FIXED_BR_DATES[mmdd] || []).forEach((label) => out.push({ date: `${d.getFullYear()}-${mmdd}`, label }));
    d.setDate(d.getDate() + 1);
  }
  return out;
}

export function decodeWmo(code) {
  return WMO_LABELS[Number(code)] || {
    icon: '🌤️',
    label: 'Tempo variável',
    outdoorOk: true,
    tip: 'Confira novamente próximo ao horário de saída.'
  };
}

function uvLevelLabel(uv) {
  const n = Number(uv) || 0;
  if (n >= 11) return 'Extremo';
  if (n >= 8) return 'Muito alto';
  if (n >= 6) return 'Alto';
  if (n >= 3) return 'Moderado';
  return 'Baixo';
}

const BR_STATES = {
  AC: 'Acre', AL: 'Alagoas', AP: 'Amapá', AM: 'Amazonas', BA: 'Bahia', CE: 'Ceará', DF: 'Distrito Federal', ES: 'Espírito Santo',
  GO: 'Goiás', MA: 'Maranhão', MT: 'Mato Grosso', MS: 'Mato Grosso do Sul', MG: 'Minas Gerais', PA: 'Pará', PB: 'Paraíba', PR: 'Paraná',
  PE: 'Pernambuco', PI: 'Piauí', RJ: 'Rio de Janeiro', RN: 'Rio Grande do Norte', RS: 'Rio Grande do Sul', RO: 'Rondônia', RR: 'Roraima',
  SC: 'Santa Catarina', SP: 'São Paulo', SE: 'Sergipe', TO: 'Tocantins'
};
const normalizeText = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

export async function geocodeCity(cityQuery) {
  const clean = String(cityQuery || '').trim();
  if (!clean) throw new Error('Informe uma cidade para consultar o clima.');

  const key = clean.toLowerCase();
  if (geoCache.has(key)) return geoCache.get(key);

  const primaryName = clean.split(',')[0].trim();
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(primaryName)}&count=10&language=pt&format=json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Serviço de localização indisponível.');
  const data = await res.json();
  const results = data.results || [];
  // "Santos, SP" / "Santa Maria, Rio Grande do Sul": respeita o estado e prefere o Brasil.
  const uf = normalizeText(clean.split(',')[1] || '');
  const state = normalizeText(BR_STATES[uf.toUpperCase()] || uf);
  const hit = (state && results.find((r) => normalizeText(r.admin1) === state))
    || results.find((r) => r.country_code === 'BR')
    || results[0];
  if (!hit) throw new Error(`Cidade "${clean}" não encontrada.`);

  const result = {
    name: hit.name,
    admin1: hit.admin1 || '',
    country: hit.country_code || '',
    displayName: [hit.name, hit.admin1].filter(Boolean).join(', '),
    lat: hit.latitude,
    lon: hit.longitude
  };
  geoCache.set(key, result);
  return result;
}

export async function detectCurrentCity() {
  let coords = null;

  // 1. No Android APK (Capacitor), usa o plugin nativo Geolocation para disparar o prompt oficial
  const nativeGeo = typeof window !== 'undefined' ? window.Capacitor?.Plugins?.Geolocation : null;
  if (nativeGeo?.requestPermissions && nativeGeo?.getCurrentPosition) {
    try {
      const perm = await nativeGeo.requestPermissions({ permissions: ['coarseLocation'] });
      const granted = perm?.coarseLocation === 'granted' || perm?.location === 'granted';
      if (!granted) {
        throw new Error('Permissão de localização negada.');
      }
      const pos = await nativeGeo.getCurrentPosition({ timeout: 10000, enableHighAccuracy: false });
      coords = { lat: pos.coords.latitude, lon: pos.coords.longitude };
    } catch (err) {
      if (/negada/i.test(String(err?.message || ''))) throw err;
    }
  }

  // 2. Fallback Web / PWA
  if (!coords) {
    if (!navigator.geolocation) {
      throw new Error('Geolocalização não suportada neste dispositivo.');
    }
    coords = await new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        pos => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
        err => reject(new Error(err.code === 1 ? 'Permissão de localização negada.' : 'Não foi possível obter sua localização.')),
        { timeout: 10000 }
      );
    });
  }

  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?lat=${coords.lat}&lon=${coords.lon}&format=json&accept-language=pt-BR`
    );
    if (res.ok) {
      const data = await res.json();
      const addr = data.address || {};
      const city = addr.city || addr.town || addr.village || addr.municipality || '';
      const st = addr.state || '';
      if (city) {
        return {
          displayName: st ? `${city}, ${st}` : city,
          lat: coords.lat,
          lon: coords.lon
        };
      }
    }
  } catch (err) { logError('weather.js:172', err); }

  return {
    displayName: `${coords.lat.toFixed(2)}, ${coords.lon.toFixed(2)}`,
    lat: coords.lat,
    lon: coords.lon
  };
}

export async function fetchCurrentWeather(cityQuery) {
  const geo = await geocodeCity(cityQuery);
  const cacheKey = `cur_v2_${geo.lat.toFixed(2)}_${geo.lon.toFixed(2)}`;
  const cached = forecastCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < 10 * 60 * 1000) return cached.data;

  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${geo.lat}&longitude=${geo.lon}` +
    `&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m` +
    `&hourly=temperature_2m,precipitation_probability,weather_code` +
    `&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max,sunrise,sunset,weather_code` +
    `&forecast_days=2&timezone=auto`;

  const res = await fetch(url);
  if (!res.ok) throw new Error('Falha ao buscar clima atual.');
  const json = await res.json();
  const cur = json.current || {};
  const daily = json.daily || {};
  const hourly = json.hourly || {};
  const wmo = decodeWmo(cur.weather_code);

  const pickHour = (targetHour, label) => {
    const times = hourly.time || [];
    const idx = times.findIndex((t, i) => i < 24 && String(t).endsWith(`T${String(targetHour).padStart(2, '0')}:00`));
    if (idx < 0) return null;
    const hw = decodeWmo(hourly.weather_code?.[idx]);
    return {
      label,
      temp: Math.round(Number(hourly.temperature_2m?.[idx]) || 0),
      rain: Number(hourly.precipitation_probability?.[idx]) || 0,
      icon: hw.icon
    };
  };

  const periods = [
    pickHour(9, 'Manhã'),
    pickHour(15, 'Tarde'),
    pickHour(21, 'Noite')
  ].filter(Boolean);

  const uvMax = Math.round((Number(daily.uv_index_max?.[0]) || 0) * 10) / 10;
  const sunrise = String(daily.sunrise?.[0] || '').slice(11, 16);
  const sunset = String(daily.sunset?.[0] || '').slice(11, 16);
  const tomorrowWmo = daily.weather_code?.[1] != null ? decodeWmo(daily.weather_code[1]) : null;

  const result = {
    city: geo.displayName,
    temp: Math.round(Number(cur.temperature_2m) || 0),
    feelsLike: Math.round(Number(cur.apparent_temperature) || 0),
    humidity: Math.round(Number(cur.relative_humidity_2m) || 0),
    precipMm: Math.round((Number(cur.precipitation) || 0) * 10) / 10,
    wind: Math.round(Number(cur.wind_speed_10m) || 0),
    max: Math.round(Number(daily.temperature_2m_max?.[0]) || 0),
    min: Math.round(Number(daily.temperature_2m_min?.[0]) || 0),
    rainProb: Number(daily.precipitation_probability_max?.[0]) || 0,
    uvMax,
    uvLabel: uvLevelLabel(uvMax),
    sunrise,
    sunset,
    periods,
    tomorrow: tomorrowWmo ? {
      icon: tomorrowWmo.icon,
      label: tomorrowWmo.label,
      min: Math.round(Number(daily.temperature_2m_min?.[1]) || 0),
      max: Math.round(Number(daily.temperature_2m_max?.[1]) || 0),
      rainProb: Number(daily.precipitation_probability_max?.[1]) || 0
    } : null,
    ...wmo
  };

  forecastCache.set(cacheKey, { ts: Date.now(), data: result });
  return result;
}

/**
 * Pesquisa automaticamente feriados, datas comemorativas e efemérides ("Hoje na História") para a data.
 */
export async function fetchTodayCalendarEvents(isoDate) {
  const year = isoDate.slice(0, 4);
  const mm = isoDate.slice(5, 7);
  const dd = isoDate.slice(8, 10);
  const mmdd = `${mm}-${dd}`;

  const holidays = [...(FIXED_BR_DATES[mmdd] || [])];
  const history = [];

  // 1. BrasilAPI Feriados Nacionais (inclui feriados móveis: Carnaval, Páscoa, Corpus Christi)
  try {
    const res = await fetch(`https://brasilapi.com.br/api/feriados/v1/${encodeURIComponent(year)}`);
    if (res.ok) {
      const list = await res.json();
      if (Array.isArray(list)) {
        list.forEach(item => {
          if (item.date === isoDate && item.name) {
            const exists = holidays.some(h => h.toLowerCase().includes(item.name.toLowerCase()));
            if (!exists) holidays.unshift(`${item.name} (Feriado Nacional)`);
          }
        });
      }
    }
  } catch (err) { logError('weather.js:281', err); }

  // 2. Wikipedia PT — Hoje na História (efemérides reais do dia)
  try {
    const res = await fetch(`https://pt.wikipedia.org/api/rest_v1/feed/onthisday/selected/${Number(mm)}/${Number(dd)}`);
    if (res.ok) {
      const data = await res.json();
      const selected = Array.isArray(data?.selected) ? data.selected : [];
      selected.slice(0, 3).forEach(ev => {
        if (ev?.text) {
          history.push({
            year: ev.year || '',
            text: String(ev.text).slice(0, 170)
          });
        }
      });
    }
  } catch (err) { logError('weather.js:298', err); }

  return {
    date: isoDate,
    holidays: Array.from(new Set(holidays)),
    history
  };
}

/**
 * Busca previsão do tempo para uma data específica (YYYY-MM-DD, até 16 dias à frente).
 */
export async function fetchWeatherForDate(cityQuery, isoDate) {
  if (!isoDate || isoDate.length < 10) {
    return { status: 'no-date', message: 'Defina uma data no evento para ver a previsão do tempo.' };
  }
  if (!String(cityQuery || '').trim()) {
    return { status: 'no-city', message: 'Informe sua cidade em Config ou Notícias para consultar o clima.' };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(`${isoDate}T00:00:00`);
  const diffDays = Math.round((target - today) / 86400000);

  if (diffDays < 0) {
    return { status: 'past', message: 'Data já passou.' };
  }
  if (diffDays > 15) {
    return {
      status: 'far',
      message: `Faltam ${diffDays} dias — a previsão detalhada abre quando faltar até 15 dias para o evento.`
    };
  }

  const geo = await geocodeCity(cityQuery);
  const cacheKey = `day_${geo.lat.toFixed(2)}_${geo.lon.toFixed(2)}_${isoDate}`;
  const cached = forecastCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < 20 * 60 * 1000) return cached.data;

  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${geo.lat}&longitude=${geo.lon}` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max,wind_speed_10m_max` +
    `&start_date=${encodeURIComponent(isoDate)}&end_date=${encodeURIComponent(isoDate)}&timezone=auto`;

  const res = await fetch(url);
  if (!res.ok) throw new Error('Previsão indisponível no momento.');
  const json = await res.json();
  const d = json.daily || {};
  if (!d.time?.length) throw new Error('Sem dados para esta data.');

  const code = d.weather_code[0];
  const max = Math.round(Number(d.temperature_2m_max[0]) || 0);
  const min = Math.round(Number(d.temperature_2m_min[0]) || 0);
  const rainProb = Number(d.precipitation_probability_max[0]) || 0;
  const uvMax = Math.round((Number(d.uv_index_max?.[0]) || 0) * 10) / 10;
  const windMax = Math.round(Number(d.wind_speed_10m_max?.[0]) || 0);
  const wmo = decodeWmo(code);

  let advice = wmo.tip;
  if (rainProb >= 60) {
    advice = `${rainProb}% de chance de chuva — leve guarda-chuva e priorize local coberto ou ative o Plano B.`;
  } else if (rainProb >= 35) {
    advice = `${rainProb}% de chance de chuva — vale ter um Plano B coberto por perto.`;
  } else if (max >= 31) {
    advice = `Dia bem quente (${max}°C) — prefira ambientes climatizados, sombra ou fim de tarde.`;
  } else if (min <= 13) {
    advice = `Vai esfriar (${min}°C) — avise para levarem casaco e considere um lugar aconchegante.`;
  }

  const result = {
    status: 'ok',
    city: geo.displayName,
    date: isoDate,
    max,
    min,
    rainProb,
    uvMax,
    windMax,
    icon: wmo.icon,
    label: wmo.label,
    outdoorOk: wmo.outdoorOk && rainProb < 50,
    advice
  };

  forecastCache.set(cacheKey, { ts: Date.now(), data: result });
  return result;
}
