(() => {
  const canvas = document.getElementById("analogClock");
  const ctx = canvas.getContext("2d");
  const digitalEl = document.getElementById("digitalClock");
  const dateEl = document.getElementById("dateDisplay");
  const formatToggle = document.getElementById("formatToggle");
  const formatLabel = document.getElementById("formatLabel");
  const timezoneSelect = document.getElementById("timezoneSelect");

  const size = canvas.width;
  const radius = size / 2;

  // A representative set of timezones. Falls back gracefully if the
  // browser doesn't support Intl.supportedValuesOf.
  function getTimezoneList() {
    if (typeof Intl.supportedValuesOf === "function") {
      try {
        return Intl.supportedValuesOf("timeZone");
      } catch (e) {
        /* fall through to manual list */
      }
    }
    return [
      "UTC",
      "America/New_York",
      "America/Chicago",
      "America/Denver",
      "America/Los_Angeles",
      "America/Sao_Paulo",
      "Europe/London",
      "Europe/Paris",
      "Europe/Berlin",
      "Europe/Moscow",
      "Africa/Cairo",
      "Africa/Johannesburg",
      "Asia/Dubai",
      "Asia/Kolkata",
      "Asia/Singapore",
      "Asia/Shanghai",
      "Asia/Tokyo",
      "Asia/Seoul",
      "Australia/Sydney",
      "Pacific/Auckland",
    ];
  }

  function populateTimezones() {
    const zones = getTimezoneList();
    const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

    // Make sure the local zone is present and selected by default.
    if (!zones.includes(localZone)) zones.unshift(localZone);
    zones.sort((a, b) => a.localeCompare(b));

    for (const zone of zones) {
      const opt = document.createElement("option");
      opt.value = zone;
      opt.textContent = zone.replace(/_/g, " ");
      timezoneSelect.appendChild(opt);
    }
    timezoneSelect.value = localZone;
  }

  // Get the current time's hour/minute/second/date components in a
  // given IANA timezone, without relying on Date parsing quirks.
  function getTimeParts(timeZone) {
    const now = new Date();
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour12: false,
      year: "numeric",
      month: "long",
      day: "numeric",
      weekday: "long",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    const parts = formatter.formatToParts(now);
    const map = {};
    for (const part of parts) map[part.type] = part.value;

    let hour = parseInt(map.hour, 10);
    if (hour === 24) hour = 0; // some locales report midnight as 24

    return {
      hour,
      minute: parseInt(map.minute, 10),
      second: parseInt(map.second, 10),
      weekday: map.weekday,
      month: map.month,
      day: map.day,
      year: map.year,
    };
  }

  function drawFace() {
    ctx.clearRect(0, 0, size, size);

    // Tick marks
    for (let i = 0; i < 60; i++) {
      const angle = (i * Math.PI) / 30;
      const isHour = i % 5 === 0;
      const outer = radius - 8;
      const inner = isHour ? radius - 20 : radius - 14;

      ctx.beginPath();
      ctx.moveTo(radius + outer * Math.sin(angle), radius - outer * Math.cos(angle));
      ctx.lineTo(radius + inner * Math.sin(angle), radius - inner * Math.cos(angle));
      ctx.strokeStyle = isHour ? "#9aa0ac" : "#4a4f5a";
      ctx.lineWidth = isHour ? 2.5 : 1.5;
      ctx.stroke();
    }
  }

  function drawHand(angle, length, width, color) {
    ctx.beginPath();
    ctx.lineCap = "round";
    ctx.moveTo(radius, radius);
    ctx.lineTo(radius + length * Math.sin(angle), radius - length * Math.cos(angle));
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function drawHands({ hour, minute, second }) {
    const secondAngle = (second * Math.PI) / 30;
    const minuteAngle = (minute * Math.PI) / 30 + secondAngle / 60;
    const hourAngle = ((hour % 12) * Math.PI) / 6 + minuteAngle / 12;

    drawHand(hourAngle, radius * 0.5, 6, "#f2f3f5");
    drawHand(minuteAngle, radius * 0.72, 4, "#f2f3f5");
    drawHand(secondAngle, radius * 0.78, 2, "#ff6b6b");

    // Center hub
    ctx.beginPath();
    ctx.arc(radius, radius, 5, 0, Math.PI * 2);
    ctx.fillStyle = "#ff6b6b";
    ctx.fill();
  }

  function updateDigital({ hour, minute, second }) {
    const use12h = formatToggle.checked;
    let displayHour = hour;
    let suffix = "";

    if (use12h) {
      suffix = hour >= 12 ? " PM" : " AM";
      displayHour = hour % 12;
      if (displayHour === 0) displayHour = 12;
    }

    const pad = (n) => String(n).padStart(2, "0");
    digitalEl.textContent = `${pad(displayHour)}:${pad(minute)}:${pad(second)}${suffix}`;
  }

  function updateDate({ weekday, month, day, year }) {
    dateEl.textContent = `${weekday}, ${month} ${day}, ${year}`;
  }

  function tick() {
    const zone = timezoneSelect.value || Intl.DateTimeFormat().resolvedOptions().timeZone;
    const parts = getTimeParts(zone);

    drawFace();
    drawHands(parts);
    updateDigital(parts);
    updateDate(parts);
  }

  function updateFormatLabel() {
    formatLabel.textContent = formatToggle.checked ? "12-hour" : "24-hour";
  }

  formatToggle.addEventListener("change", () => {
    updateFormatLabel();
    tick();
  });
  timezoneSelect.addEventListener("change", tick);

  populateTimezones();
  updateFormatLabel();
  tick();
  setInterval(tick, 1000);
})();
