(() => {
  const API_BASE = "https://api-open.data.gov.sg/v2/real-time/api";
  const REFRESH_MS = 5 * 60 * 1000;

  // Approximate clubhouse coordinates. Good enough to pick the nearest
  // NEA forecast area / weather station for each course.
  const COURSES = [
    {
      id: "horizon-hills",
      name: "Horizon Hills Golf Club",
      location: "Nusajaya, Johor Bahru, Malaysia",
      country: "MY",
      lat: 1.4321,
      lon: 103.6367,
    },
    {
      id: "forest-city",
      name: "Forest City Golf Club",
      location: "Gelang Patah, Johor Bahru, Malaysia",
      country: "MY",
      lat: 1.4189,
      lon: 103.6224,
    },
    {
      id: "orchid",
      name: "Orchid Country Club",
      location: "Yishun, Singapore",
      country: "SG",
      lat: 1.409,
      lon: 103.8258,
    },
    {
      id: "keppel",
      name: "Keppel Club",
      location: "Telok Blangah, Singapore",
      country: "SG",
      lat: 1.2705,
      lon: 103.8102,
    },
    {
      id: "mandai",
      name: "Mandai Golf Club",
      location: "Mandai, Singapore",
      country: "SG",
      lat: 1.4135,
      lon: 103.7891,
    },
    {
      id: "warren",
      name: "Warren Golf & Country Club",
      location: "Clementi, Singapore",
      country: "SG",
      lat: 1.3346,
      lon: 103.7714,
    },
  ];

  function haversineKm(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
  }

  function forecastIcon(text) {
    const t = (text || "").toLowerCase();
    if (t.includes("thunder")) return "⛈️";
    if (t.includes("heavy") && (t.includes("rain") || t.includes("shower"))) return "🌧️";
    if (t.includes("shower") || t.includes("rain") || t.includes("drizzle")) return "🌦️";
    if (t.includes("mist") || t.includes("fog") || t.includes("haz")) return "🌫️";
    if (t.includes("windy")) return "💨";
    if (t.includes("cloudy") && t.includes("partly")) return "⛅";
    if (t.includes("cloudy") || t.includes("overcast")) return "☁️";
    if (t.includes("fair") || t.includes("sunny") || t.includes("clear")) {
      return t.includes("night") ? "🌙" : "☀️";
    }
    return "🌤️";
  }

  function degToCompass(deg) {
    if (deg == null || Number.isNaN(deg)) return "";
    const dirs = [
      "N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
      "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW",
    ];
    const idx = Math.round(deg / 22.5) % 16;
    return dirs[idx];
  }

  async function fetchJson(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (json.code !== 0) throw new Error(json.errorMsg || "API error");
    return json.data;
  }

  async function fetchTwoHourForecast() {
    const data = await fetchJson(`${API_BASE}/two-hr-forecast`);
    const areas = (data.area_metadata || []).map((a) => ({
      name: a.name,
      lat: a.label_location?.latitude,
      lon: a.label_location?.longitude,
    }));
    const item = (data.items || [])[0];
    const forecastByArea = new Map();
    (item?.forecasts || []).forEach((f) => forecastByArea.set(f.area, f.forecast));
    return { areas, forecastByArea, timestamp: item?.timestamp };
  }

  async function fetchStationMetric(endpoint, defaultUnit) {
    const data = await fetchJson(`${API_BASE}/${endpoint}`);
    const stations = (data.stations || []).map((s) => ({
      id: s.id || s.deviceId,
      name: s.name,
      lat: s.location?.latitude,
      lon: s.location?.longitude,
    }));
    const reading = (data.readings || [])[0];
    const valueByStation = new Map();
    (reading?.data || []).forEach((d) => valueByStation.set(d.stationId, d.value));
    return {
      stations,
      valueByStation,
      timestamp: reading?.timestamp,
      unit: data.readingUnit || defaultUnit,
    };
  }

  async function fetchUvIndex() {
    try {
      const data = await fetchJson(`${API_BASE}/uv-index`);
      const record = (data.records || [])[0];
      const indexArr = record?.index || [];
      const latest = indexArr[indexArr.length - 1];
      return { value: latest?.value ?? null };
    } catch (e) {
      return { value: null };
    }
  }

  async function fetchPsi() {
    try {
      const data = await fetchJson(`${API_BASE}/psi`);
      const item = (data.items || [])[0];
      const readings = item?.readings?.psiTwentyFourHourly || {};
      const values = Object.values(readings).filter((v) => typeof v === "number");
      const avg = values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
      return { value: avg };
    } catch (e) {
      return { value: null };
    }
  }

  function nearestStationValue(course, metric) {
    if (!metric || !metric.stations.length) return null;
    let nearest = null;
    let best = Infinity;
    for (const s of metric.stations) {
      if (s.lat == null || s.lon == null) continue;
      if (!metric.valueByStation.has(s.id)) continue;
      const d = haversineKm(course.lat, course.lon, s.lat, s.lon);
      if (d < best) {
        best = d;
        nearest = s;
      }
    }
    if (!nearest) return null;
    return { value: metric.valueByStation.get(nearest.id), station: nearest, distanceKm: best };
  }

  function renderSkeleton() {
    const grid = document.getElementById("courseGrid");
    grid.innerHTML = COURSES.map((course) => `
      <article class="course-card" data-country="${course.country}">
        <div class="course-card__header">
          <div>
            <h2 class="course-card__name">${course.name}</h2>
            <p class="course-card__location">${course.location}</p>
          </div>
          <div class="course-card__icon" id="icon-${course.id}">🌤️</div>
        </div>
        <p class="course-card__forecast" id="forecast-${course.id}">Loading…</p>
        <p class="course-card__note" id="note-${course.id}"></p>
        <div class="course-card__metrics">
          <div class="metric">
            <span class="metric__label">Temp</span>
            <span class="metric__value" id="temp-${course.id}">--</span>
          </div>
          <div class="metric">
            <span class="metric__label">Humidity</span>
            <span class="metric__value" id="humidity-${course.id}">--</span>
          </div>
          <div class="metric">
            <span class="metric__label">Rain (5 min)</span>
            <span class="metric__value" id="rain-${course.id}">--</span>
          </div>
          <div class="metric">
            <span class="metric__label">Wind</span>
            <span class="metric__value" id="wind-${course.id}">--</span>
          </div>
        </div>
        ${course.country === "MY"
          ? `<p class="course-card__badge">⚠️ Outside NEA coverage — nearest Singapore reading shown as an approximation</p>`
          : ""}
      </article>
    `).join("");
  }

  function applyForecast(course, forecast) {
    const forecastEl = document.getElementById(`forecast-${course.id}`);
    const iconEl = document.getElementById(`icon-${course.id}`);
    if (!forecast || !forecast.areas.length) {
      forecastEl.textContent = "Forecast unavailable";
      iconEl.textContent = "❓";
      return;
    }
    let nearest = null;
    let best = Infinity;
    for (const area of forecast.areas) {
      if (area.lat == null || area.lon == null) continue;
      const d = haversineKm(course.lat, course.lon, area.lat, area.lon);
      if (d < best) {
        best = d;
        nearest = area;
      }
    }
    if (!nearest) {
      forecastEl.textContent = "Forecast unavailable";
      iconEl.textContent = "❓";
      return;
    }
    const text = forecast.forecastByArea.get(nearest.name) || "No data";
    forecastEl.textContent = text;
    iconEl.textContent = forecastIcon(text);
    course._areaName = nearest.name;
  }

  function applyStationMetric(course, key, metric, formatter) {
    const el = document.getElementById(`${key}-${course.id}`);
    const result = nearestStationValue(course, metric);
    if (!result || result.value == null) {
      el.textContent = "N/A";
      return;
    }
    el.textContent = formatter(result.value);
    if (key === "temp") course._stationName = result.station.name;
  }

  function applyWind(course, windSpeed, windDir) {
    const el = document.getElementById(`wind-${course.id}`);
    const speedResult = nearestStationValue(course, windSpeed);
    const dirResult = nearestStationValue(course, windDir);
    if (!speedResult || speedResult.value == null) {
      el.textContent = "N/A";
      return;
    }
    const unit = (windSpeed && windSpeed.unit) || "knots";
    const compass = dirResult && dirResult.value != null ? degToCompass(dirResult.value) : "";
    el.textContent = `${speedResult.value.toFixed(1)} ${unit}${compass ? " " + compass : ""}`;
  }

  function updateAreaNote(course) {
    const el = document.getElementById(`note-${course.id}`);
    if (!el) return;
    const parts = [];
    if (course._areaName) parts.push(`Area: ${course._areaName}`);
    if (course._stationName) parts.push(`Station: ${course._stationName}`);
    el.textContent = parts.join(" · ");
  }

  function setRefreshing(isRefreshing) {
    const btn = document.getElementById("refreshBtn");
    btn.disabled = isRefreshing;
    btn.textContent = isRefreshing ? "Refreshing…" : "Refresh";
  }

  async function loadAll() {
    setRefreshing(true);
    const results = await Promise.allSettled([
      fetchTwoHourForecast(),
      fetchStationMetric("air-temperature", "°C"),
      fetchStationMetric("relative-humidity", "%"),
      fetchStationMetric("rainfall", "mm"),
      fetchStationMetric("wind-speed", "knots"),
      fetchStationMetric("wind-direction", "°"),
      fetchUvIndex(),
      fetchPsi(),
    ]);

    const [forecastR, tempR, humR, rainR, windSpeedR, windDirR, uvR, psiR] = results;
    const forecast = forecastR.status === "fulfilled" ? forecastR.value : null;
    const temp = tempR.status === "fulfilled" ? tempR.value : null;
    const hum = humR.status === "fulfilled" ? humR.value : null;
    const rain = rainR.status === "fulfilled" ? rainR.value : null;
    const windSpeed = windSpeedR.status === "fulfilled" ? windSpeedR.value : null;
    const windDir = windDirR.status === "fulfilled" ? windDirR.value : null;

    for (const course of COURSES) {
      applyForecast(course, forecast);
      applyStationMetric(course, "temp", temp, (v) => `${v.toFixed(1)}°C`);
      applyStationMetric(course, "humidity", hum, (v) => `${Math.round(v)}%`);
      applyStationMetric(course, "rain", rain, (v) => `${v.toFixed(1)} mm`);
      applyWind(course, windSpeed, windDir);
      updateAreaNote(course);
    }

    const uvValue = uvR.status === "fulfilled" ? uvR.value.value : null;
    document.getElementById("uvValue").textContent = uvValue != null ? uvValue : "N/A";

    const psiValue = psiR.status === "fulfilled" ? psiR.value.value : null;
    document.getElementById("psiValue").textContent = psiValue != null ? Math.round(psiValue) : "N/A";

    const now = new Intl.DateTimeFormat("en-SG", {
      timeZone: "Asia/Singapore",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(new Date());
    document.getElementById("lastRefreshed").textContent = `${now} SGT`;

    setRefreshing(false);
  }

  renderSkeleton();
  loadAll();
  document.getElementById("refreshBtn").addEventListener("click", loadAll);
  setInterval(loadAll, REFRESH_MS);
})();
