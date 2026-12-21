/**
 * Serviço de Clima & Localização (100% gratuito, sem chave API, CORS aberto).
 * Usa Open-Meteo Forecast API + Open-Meteo Geocoding + Nominatim reverse geocoding.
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

export function decodeWmo(code) {
  return WMO_LABELS[Number(code)] || {
    icon: '🌤️',
    label: 'Tempo variável',
    outdoorOk: true,
    tip: 'Confira novamente próximo ao horário de saída.'
  };
}

export async function geocodeCity(cityQuery) {
  const clean = String(cityQuery || '').trim();
  if (!clean) throw new Error('Informe uma cidade para consultar o clima.');

  const key = clean.toLowerCase();
  if (geoCache.has(key)) return geoCache.get(key);

  // Tenta nome completo e, se tiver vírgula (ex: "Curitiba, PR"), tenta a parte principal também
  const primaryName = clean.split(',')[0].trim();
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(primaryName)}&count=5&language=pt&format=json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Serviço de localização indisponível.');
  const data = await res.json();
  const hit = data.results?.[0];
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
  if (!navigator.geolocation) {
    throw new Error('Geolocalização não suportada neste navegador.');
  }

  const coords = await new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      pos => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      err => reject(new Error(err.code === 1 ? 'Permissão de localização negada.' : 'Não foi possível obter sua localização.')),
      { timeout: 10000 }
    );
  });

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
  } catch (err) {}

  return {
    displayName: `${coords.lat.toFixed(2)}, ${coords.lon.toFixed(2)}`,
    lat: coords.lat,
    lon: coords.lon
  };
}

export async function fetchCurrentWeather(cityQuery) {
  const geo = await geocodeCity(cityQuery);
  const cacheKey = `cur_${geo.lat.toFixed(2)}_${geo.lon.toFixed(2)}`;
  const cached = forecastCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < 10 * 60 * 1000) return cached.data;

  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${geo.lat}&longitude=${geo.lon}` +
    `&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m` +
    `&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code` +
    `&forecast_days=1&timezone=auto`;

  const res = await fetch(url);
  if (!res.ok) throw new Error('Falha ao buscar clima atual.');
  const json = await res.json();
  const cur = json.current || {};
  const daily = json.daily || {};
  const wmo = decodeWmo(cur.weather_code);

  const result = {
    city: geo.displayName,
    temp: Math.round(Number(cur.temperature_2m) || 0),
    feelsLike: Math.round(Number(cur.apparent_temperature) || 0),
    wind: Math.round(Number(cur.wind_speed_10m) || 0),
    max: Math.round(Number(daily.temperature_2m_max?.[0]) || 0),
    min: Math.round(Number(daily.temperature_2m_min?.[0]) || 0),
    rainProb: Number(daily.precipitation_probability_max?.[0]) || 0,
    ...wmo
  };

  forecastCache.set(cacheKey, { ts: Date.now(), data: result });
  return result;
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
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max` +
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
    icon: wmo.icon,
    label: wmo.label,
    outdoorOk: wmo.outdoorOk && rainProb < 50,
    advice
  };

  forecastCache.set(cacheKey, { ts: Date.now(), data: result });
  return result;
}
