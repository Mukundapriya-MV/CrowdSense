// ============================================================
// CrowdSense v4.0 — script.js
// 10 Zones: Parking A/B, Main Gate, Canteen, Juice Corner,
//           Cafe, Dining Hall, Library, Auditorium, Sports
// Gate: CLOSED 8:00 PM – 6:00 AM
// Red Alert: fires when any zone > 75% capacity
// ============================================================
const firebaseConfig = {
  apiKey:            "AIzaSyAay8Ah3-pMbeABP3V_hK0Gf5FUTs0t2MU",
  authDomain:        "crowdsense-f59b7.firebaseapp.com",
  databaseURL:       "https://crowdsense-f59b7-default-rtdb.firebaseio.com",
  projectId:         "crowdsense-f59b7",
  storageBucket:     "crowdsense-f59b7.firebasestorage.app",
  messagingSenderId: "46312467263",
  appId:             "1:46312467263:web:ecdf30a823eae9d052018a"
};
const app = firebase.initializeApp(firebaseConfig);
const db  = firebase.database();

let allData      = {};
let prioritySafe = false;
let currentLang  = 'en';
let currentTheme = 'dark';
let isAdmin      = false;

const PARKING_KEYS = ['parking_a', 'parking_b'];
const CROWD_KEYS   = ['main_gate','canteen','juice_corner','cafe','dining_hall','library','auditorium','sports_zone'];

// ── ALTERNATE PARKING ─────────────────────────────────────────
const ALTERNATE_PARKING = {
  en: [
    { name:'Road Side — Near Admin Block',    distance:'3 min walk', capacity:'~40 vehicles', note:'Turn right at main gate, park along the road.' },
    { name:'Open Ground — Behind Auditorium', distance:'5 min walk', capacity:'~80 vehicles', note:'Used during events. Security will guide you.' },
    { name:'Staff Quarters Lane',             distance:'4 min walk', capacity:'~30 vehicles', note:'Available after 6PM on weekdays.' },
    { name:'Workshop Area — West Campus',     distance:'6 min walk', capacity:'~60 vehicles', note:'Shaded parking. Open during college hours.' },
  ],
  ta: [
    { name:'சாலை ஓரம் — நிர்வாக தொகுதி அருகில்',          distance:'3 நிமிட நடை', capacity:'~40 வாகனங்கள்', note:'முக்கிய வாயிலில் வலதுபுறம் திரும்பி சாலை ஓரத்தில் நிறுத்தவும்.' },
    { name:'திறந்தவெளி மைதானம் — ஆடிட்டோரியம் பின்புறம்', distance:'5 நிமிட நடை', capacity:'~80 வாகனங்கள்', note:'நிகழ்வுகளின்போது பயன்படுத்தப்படுகிறது.' },
    { name:'ஊழியர் குடியிருப்பு சந்து',                    distance:'4 நிமிட நடை', capacity:'~30 வாகனங்கள்', note:'வார நாட்களில் மாலை 6 மணிக்கு பிறகு கிடைக்கும்.' },
    { name:'பட்டறை பகுதி — மேற்கு வளாகம்',                 distance:'6 நிமிட நடை', capacity:'~60 வாகனங்கள்', note:'நிழல் நிறுத்துமிடம். கல்லூரி நேரங்களில் திறந்திருக்கும்.' },
  ]
};

// ── THEME & LANGUAGE ──────────────────────────────────────────
function toggleTheme() {
  currentTheme = currentTheme === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', currentTheme);
  document.getElementById('theme-btn').textContent = currentTheme === 'dark' ? '🌙' : '☀️';
}
function toggleLang() {
  currentLang = currentLang === 'en' ? 'ta' : 'en';
  document.getElementById('lang-btn').textContent = '🌐 ' + (currentLang === 'en' ? 'EN' : 'தமிழ்');
  document.querySelectorAll('[data-en]').forEach(el => {
    const val = el.getAttribute('data-' + currentLang);
    if (val) el.textContent = val;
  });
  document.getElementById('ai-input').placeholder = currentLang === 'ta'
    ? 'நிறுத்துமிடம் அல்லது கூட்டம் பற்றி கேளுங்கள்...'
    : 'Ask about parking or crowd...';
  refreshAll();
}

// ── TIME HELPERS ──────────────────────────────────────────────
function getCurrentHour() { const d = new Date(); return d.getHours() + d.getMinutes() / 60; }
function isCampusOpen()   { const h = getCurrentHour(); return (h >= 6.0 && h < 20.0); }

function getTimePeriodLabel() {
  const h = getCurrentHour(), ta = currentLang === 'ta';
  if (!isCampusOpen())  return ta ? '🔒 வளாகம் மூடப்பட்டுள்ளது (8 PM – 6 AM)' : '🔒 Campus Closed (8:00 PM – 6:00 AM)';
  if (h < 7.0)          return ta ? '🌄 ஆரம்ப பணியாளர்கள் வருகின்றனர்' : '🌄 Early Workers Arriving (6–7 AM)';
  if (h < 8.0)          return ta ? '🌅 பணியாளர்கள் செயலில் உள்ளனர்' : '🌅 Staff & Workers Active (7–8 AM)';
  if (h < 9.0)          return ta ? '🎒 மாணவர்கள் வருகிறார்கள் — நிறுத்துமிடம் நிரம்புகிறது' : '🎒 Students Arriving — Parking Filling Up';
  if (h < 9.5)          return ta ? '🎒 காலை நிரப்பு — நிறுத்துமிடம் 80% நிரம்பியது' : '🎒 Morning Fill — Parking ~80% Full';
  if (h < 10.5)         return ta ? '📚 வகுப்புகள் நடக்கின்றன — நிறுத்துமிடம் நிரம்பியது' : '📚 Classes Running — Parking Full';
  if (h < 11.0)         return ta ? '☕ இடைவேளை நேரம் — Cafe & Juice நிரம்புகிறது' : '☕ Break Time — Cafe & Juice Corner Busy';
  if (h < 12.0)         return ta ? '📚 வகுப்புகள் நடக்கின்றன — மதிய உணவுக்கு முன்' : '📚 Classes Running — Pre-Lunch Period';
  if (h < 12.5)         return ta ? '🍽 மதிய உணவு ஆரம்பம் — உணவகங்கள் நிரம்புகின்றன' : '🍽 Lunch Starting — All Food Zones Filling';
  if (h < 13.5)         return ta ? '🔴 மதிய உணவு உச்சம் — உணவகங்கள் 90% நிரம்பியது' : '🔴 LUNCH PEAK — All Food Zones ~90% Full';
  if (h < 14.0)         return ta ? '🍽 மதிய உணவு முடிகிறது — கூட்டம் குறைகிறது' : '🍽 Lunch Clearing — Crowds Reducing';
  if (h < 16.0)         return ta ? '📚 பிற்பகல் வகுப்புகள் — நூலகம் நிரம்புகிறது' : '📚 Afternoon Classes — Library Study Sessions';
  if (h < 17.0)         return ta ? '🚗 புறப்பாடு நேரம் — மாணவர்கள் வெளியேறுகிறார்கள்' : '🚗 Departure Time — Students Leaving';
  if (h < 18.5)         return ta ? '🌆 நிறுத்துமிடம் காலியாகுகிறது' : '🌆 Campus Clearing — Parking Emptying';
  return                      ta ? '🌆 மாலை — வளாகம் காலியாகுகிறது' : '🌆 Evening — Campus Nearly Empty';
}

// ── PAGE ROUTING ──────────────────────────────────────────────
function showPage(id) {
  ['page-home','page-parking','page-crowd','page-ai','page-contact','page-admin'].forEach(p => {
    document.getElementById(p).style.display = (p === id) ? 'block' : 'none';
  });
  // Update active nav link on home page
  document.querySelectorAll('.nav-link').forEach(btn => btn.classList.remove('active'));
  if (id === 'page-parking') renderParking(allData);
  if (id === 'page-crowd')   renderCrowd(allData);
  if (id === 'page-admin')   renderAdmin(allData);
}
function showAdmin()  { document.getElementById('admin-modal').classList.add('open'); }
function closeAdmin() { document.getElementById('admin-modal').classList.remove('open'); }
function doAdminLogin() {
  const u = document.getElementById('admin-user').value;
  const p = document.getElementById('admin-pass').value;
  if (u === 'admin' && p === 'sece2025') {
    isAdmin = true; closeAdmin(); showPage('page-admin'); loadReports();
  } else {
    alert('Incorrect credentials. Try admin / sece2025');
  }
}

// ── STATUS ────────────────────────────────────────────────────
function getStatus(score) {
  const ta = currentLang === 'ta';
  if (score >= 70) return { label:'Safe',     card:'c-safe',   pill:'p-safe',   ring:'r-safe',   color:'var(--green)', verdict: ta?'நுழைய பாதுகாப்பானது':'Safe to Enter' };
  if (score >= 40) return { label:'Moderate', card:'c-mod',    pill:'p-mod',    ring:'r-mod',    color:'var(--mod)',   verdict: ta?'கூட்டமாகிறது':'Getting Crowded' };
  return                  { label:'Danger',   card:'c-danger', pill:'p-danger', ring:'r-danger', color:'var(--red)',   verdict: ta?'தவிர்க்கவும்':'Avoid Zone' };
}
function to10(s) { return (s / 10).toFixed(1); }

// ── RED ALERT ADVICE PER ZONE ─────────────────────────────────
function getRedTip(key, pct, h, ta) {
  const tips = {
    en: {
      main_gate:    pct >= 88
        ? `🔴 EMERGENCY: Gate extremely congested (${pct}%). Use rear entrance near Block D. Security deployed.`
        : `🟠 WARNING: Gate busy (${pct}%). Stagger entry — wait 10 mins for crowd to ease.`,
      parking_a:    `🔴 Parking A is ${pct}% full. ${pct >= 90 ? 'NO SLOTS — use alternate zones.' : 'Very few slots left — consider alternate parking.'}`,
      parking_b:    `🔴 Parking B is ${pct}% full. ${pct >= 90 ? 'NO SLOTS — use alternate zones.' : 'Very few slots left.'}`,
      canteen:      h >= 12.0 && h < 14.0
        ? `🔴 Lunch peak! Canteen ${pct}% full. Visit after 2:00 PM or try Juice Corner.`
        : `🔴 Canteen unusually busy (${pct}%). Visit in 15–20 minutes.`,
      juice_corner: h >= 10.5 && h < 11.0
        ? `🟠 Break-time rush (${pct}%). Queue expected — come back in 15 mins.`
        : `🔴 Juice Corner ${pct}% full. Try Campus Cafe instead.`,
      cafe:         h >= 10.5 && h < 11.0
        ? `🟠 Break-time rush at Cafe (${pct}%). Short queue expected.`
        : `🔴 Cafe ${pct}% full. Try Juice Corner or wait until 2:30 PM.`,
      dining_hall:  `🔴 Dining Hall ${pct}% full (day scholar lunch peak). Visit after 2:00 PM.`,
      library:      `🟠 Library ${pct}% occupied — study session in progress. Upper floor may have seats.`,
      auditorium:   `🟠 Auditorium ${pct}% full — event/seminar in progress. Check notice board for schedule.`,
      sports_zone:  `🟠 Sports Complex ${pct}% occupied. Try off-peak hours: 7–8 AM or after 5 PM.`,
    },
    ta: {
      main_gate:    pct >= 88
        ? `🔴 அவசரநிலை: வாயில் மிகவும் நெரிசலாக உள்ளது (${pct}%). D தொகுதி அருகில் பின்னால் நுழைவு பயன்படுத்துங்கள்.`
        : `🟠 எச்சரிக்கை: வாயில் கூட்டமாக உள்ளது (${pct}%). 10 நிமிடம் காத்திருங்கள்.`,
      parking_a:    `🔴 A தொகுதி ${pct}% நிரம்பியது. ${pct >= 90 ? 'இடமில்லை — மாற்று மண்டலம் பயன்படுத்துங்கள்.' : 'சில இடங்களே உள்ளன.'}`,
      parking_b:    `🔴 B தொகுதி ${pct}% நிரம்பியது. ${pct >= 90 ? 'இடமில்லை — மாற்று மண்டலம் பயன்படுத்துங்கள்.' : 'சில இடங்களே உள்ளன.'}`,
      canteen:      h >= 12.0 && h < 14.0
        ? `🔴 மதிய உணவு உச்சம்! உணவகம் ${pct}% நிரம்பியது. மாலை 2 மணிக்கு பிறகு வாருங்கள்.`
        : `🔴 உணவகம் கூட்டமாக உள்ளது (${pct}%). 15-20 நிமிடம் காத்திருங்கள்.`,
      juice_corner: `🔴 Juice Corner ${pct}% நிரம்பியது. Cafe முயற்சிக்கவும்.`,
      cafe:         `🔴 Cafe ${pct}% நிரம்பியது. மாலை 2:30 வரை காத்திருங்கள்.`,
      dining_hall:  `🔴 சாப்பாட்டு அரங்கம் ${pct}% நிரம்பியது. மாலை 2 மணிக்கு பிறகு வாருங்கள்.`,
      library:      `🟠 நூலகம் ${pct}% நிரம்பியது — படிப்பு அமர்வு நடக்கிறது. மேல் தளத்தில் இடம் கிடைக்கலாம்.`,
      auditorium:   `🟠 ஆடிட்டோரியம் ${pct}% நிரம்பியது — நிகழ்ச்சி நடக்கிறது.`,
      sports_zone:  `🟠 விளையாட்டு வளாகம் ${pct}% நிரம்பியது. காலை 7-8 அல்லது மாலை 5 மணிக்கு பிறகு வாருங்கள்.`,
    }
  };
  return (tips[ta ? 'ta' : 'en'][key]) || `Zone ${pct}% full.`;
}

// ── NAV TIPS ──────────────────────────────────────────────────
const navTips = {
  en: {
    main_gate:    'Main entrance. Show ID at security. Peak: 8–9AM arrivals & 4–5PM departures.',
    parking_a:    'Enter from North Gate. Turn left at water tank. Fills by 9:30AM.',
    parking_b:    'Enter from South Gate. Ramp near admin block. Staff rows 1–3 reserved.',
    canteen:      'Open 7AM–8PM. Avoid 12:30–1:30PM peak. Side entrance near Block C.',
    juice_corner: 'Near main canteen. Busy 10:30–11AM and 12:30–2PM. Quick service.',
    cafe:         'Block B ground floor. Snacks & beverages. Crowded at break and lunch.',
    dining_hall:  'Hostel block. Day scholars welcome at lunch. 12:30–2PM is peak.',
    library:      'East Wing entrance. Fills during class hours. Quietest during lunch (12:30–2PM).',
    auditorium:   'Usually near-empty. Fills quickly when seminars/events are scheduled.',
    sports_zone:  'Active 7–8AM and 5–6PM. Quiet during class hours (9AM–4PM).'
  },
  ta: {
    main_gate:    'முக்கிய நுழைவு. பாதுகாப்பு சோதனையில் அடையாள அட்டை காட்டவும்.',
    parking_a:    'வடக்கு வாயிலில் நுழையவும். தண்ணீர் தொட்டியில் இடதுபுறம். காலை 9:30 மணிக்குள் நிரம்பும்.',
    parking_b:    'தெற்கு வாயிலில் நுழையவும். நிர்வாக தொகுதி அருகில் சாலை.',
    canteen:      'காலை 7–மாலை 8. 12:30–1:30 தவிர்க்கவும். C தொகுதி பக்க நுழைவு.',
    juice_corner: 'முக்கிய உணவகத்தின் அருகில். 10:30–11AM மற்றும் மதிய உணவில் நிரம்பும்.',
    cafe:         'B தொகுதி தரை தளம். சிற்றுண்டி மற்றும் பானங்கள்.',
    dining_hall:  'விடுதி தொகுதி. மதிய உணவில் தினசரி மாணவர்கள் வரவேற்கப்படுகிறார்கள்.',
    library:      'கிழக்கு சிறகு நுழைவு. வகுப்பு நேரங்களில் படிப்படியாக நிரம்பும்.',
    auditorium:   'பொதுவாக காலியாக இருக்கும். நிகழ்ச்சிகளின்போது விரைவாக நிரம்பும்.',
    sports_zone:  'காலை 7-8 மற்றும் மாலை 5-6 செயலில் உள்ளது.'
  }
};

// ── BUILD ZONE CARD ───────────────────────────────────────────
function buildCard(key, data, highlight, showParkLabel) {
  const score  = data.safety_score || 0;
  const crowd  = data.crowd_count  || 0;
  const cap    = data.capacity     || 100;
  const name   = data.name  || key.replace(/_/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
  const area   = data.area  || 'Campus Zone';
  const closed = !isCampusOpen();
  const ta     = currentLang === 'ta';
  const tip    = (navTips[currentLang] || navTips.en)[key] || '';
  const h      = getCurrentHour();
  const pct    = cap > 0 ? Math.min(100, Math.round((crowd / cap) * 100)) : 0;

  if (closed) return `
  <div class="zone-card c-closed">
    <div class="c-head">
      <div><p class="c-name">${name}</p><p class="c-area">${area}</p></div>
      <span class="s-pill p-closed">🔒 ${ta ? 'மூடப்பட்டது' : 'Closed'}</span>
    </div>
    <div style="text-align:center;padding:1.5rem 0">
      <div style="font-size:2.5rem;margin-bottom:8px">🔒</div>
      <p style="font-size:0.9rem;font-weight:600;color:var(--text2)">${ta ? 'வளாகம் மூடப்பட்டுள்ளது' : 'Campus is Closed'}</p>
      <p style="font-size:0.75rem;margin-top:4px;color:var(--text2)">${ta ? 'காலை 6:00 மணிக்கு திறக்கும்' : 'Opens at 6:00 AM'}</p>
    </div>
  </div>`;

  const st = getStatus(score);
  const parkLabel = showParkLabel ? `<span class="card-label">🚗 ${ta ? 'வாகனங்கள்' : 'Vehicles'}</span>` : '';
  const isDanger  = st.label === 'Danger';
  const redTip    = isDanger ? `<div class="red-alert-tip">${getRedTip(key, pct, h, ta)}</div>` : '';

  return `
  <div class="zone-card ${st.card}${highlight ? ' star' : ''}">
    ${parkLabel}
    <div class="c-head">
      <div><p class="c-name">${highlight ? '⭐ ' : ''}${isDanger ? '🚨 ' : ''}${name}</p><p class="c-area">${area}</p></div>
      <span class="s-pill ${st.pill}">${isDanger ? '🔴 ' : ''}${st.label}</span>
    </div>
    <div class="ring-row">
      <div class="ring ${st.ring}">${to10(score)}</div>
      <div>
        <p class="ring-lbl">${ta ? 'பாதுகாப்பு மதிப்பெண் / 10' : 'Safety Score / 10'}</p>
        <p class="ring-verdict" style="color:${st.color}">${st.verdict}</p>
      </div>
    </div>
    <div class="pb-row">
      <span>${showParkLabel ? (ta?'நிரப்பு நிலை':'Fill Level') : (ta?'கூட்ட அளவு':'Crowd Level')}</span>
      <span style="color:${st.color};font-weight:${isDanger?'700':'400'}">${pct}% ${ta?'நிரம்பியது':'Full'}${isDanger?' ⚠':''}</span>
    </div>
    <div class="pb-track"><div class="pb-fill" style="width:${pct}%;background:${st.color}"></div></div>
    <div class="c-foot">
      <div><p class="cf-lbl">${showParkLabel?(ta?'வாகனங்கள்':'Vehicles'):(ta?'மக்கள்':'People')}</p><p class="cf-val">${crowd}</p></div>
      <div><p class="cf-lbl">${ta?'திறன்':'Capacity'}</p><p class="cf-val">${cap}</p></div>
      <div><p class="cf-lbl">${ta?'இலவச இடம்':'Free Slots'}</p><p class="cf-val" style="color:${Math.max(0,cap-crowd)<10?'var(--red)':'var(--green)'}">${Math.max(0,cap-crowd)}</p></div>
    </div>
    ${redTip}
    <div class="nav-tip">📍 ${tip}</div>
  </div>`;
}

// ── PARKING PAGE ──────────────────────────────────────────────
function renderParking(data) {
  const ta = currentLang === 'ta', closed = !isCampusOpen();
  const badge = document.getElementById('park-time-badge');
  if (badge) badge.textContent = getTimePeriodLabel();

  let totalCap = 0, totalParked = 0, totalFree = 0;
  PARKING_KEYS.forEach(k => {
    const d = data[k] || {};
    totalCap    += (d.capacity    || 0);
    totalParked += (d.crowd_count || 0);
    totalFree   += Math.max(0,(d.capacity||0)-(d.crowd_count||0));
  });
  const fillPct = totalCap ? Math.round((totalParked / totalCap) * 100) : 0;
  const el = id => document.getElementById(id);

  if (el('ps-total-cap')) el('ps-total-cap').textContent = closed ? '—' : totalCap;
  if (el('ps-parked'))    el('ps-parked').textContent    = closed ? '—' : totalParked;
  if (el('ps-free'))      el('ps-free').textContent      = closed ? '—' : totalFree;
  if (el('ps-fill'))      el('ps-fill').textContent      = closed ? '—' : fillPct + '%';

  // Bus note
  const h = getCurrentHour();
  const busBanner = el('bus-parking-note');
  if (busBanner) busBanner.style.display = (!closed && h >= 9.0 && h < 16.0) ? 'flex' : 'none';

  // Alternate parking
  const altBox = el('alt-park-box');
  if (altBox) {
    if (!closed && fillPct >= 80) {
      const alts = ALTERNATE_PARKING[currentLang] || ALTERNATE_PARKING.en;
      el('alt-park-title').textContent = ta
        ? `⚠ நிறுத்துமிடம் ${fillPct}% நிரம்பியது — மாற்று இடங்கள் கிடைக்கின்றன`
        : `⚠ Parking ${fillPct}% Full — Alternate Zones Available`;
      el('alt-park-desc').innerHTML = alts.map(a =>
        `<strong>${a.name}</strong> (${a.distance} · ${a.capacity}) — ${a.note}`
      ).join('<br/>');
      altBox.style.display = 'flex';
    } else {
      altBox.style.display = 'none';
    }
  }

  const grid = el('park-cards-grid');
  if (!grid) return;
  if (!data || !Object.keys(data).length) {
    grid.innerHTML = '<div class="load-ph"><div class="spinner"></div><p>Loading...</p></div>'; return;
  }
  let html = '';
  // Show danger parking zones first
  const dangerFirst = [...PARKING_KEYS].sort((a,b) => {
    const sa = (data[a]||{}).safety_score||100, sb = (data[b]||{}).safety_score||100;
    return sa - sb;
  });
  dangerFirst.forEach(k => { if (data[k]) html += buildCard(k, data[k], false, true); });
  grid.innerHTML = html || '<div class="load-ph"><p>No parking data yet.</p></div>';
}

// ── CROWD PAGE ────────────────────────────────────────────────
function renderCrowd(data) {
  const ta = currentLang === 'ta', closed = !isCampusOpen();
  const badge = document.getElementById('crowd-time-badge');
  if (badge) badge.textContent = getTimePeriodLabel();

  const el = id => document.getElementById(id);

  // Find best zone
  let bestKey = null, bestVal = -1;
  for (const key of CROWD_KEYS) {
    if (!data[key]) continue;
    const d   = data[key];
    const val = prioritySafe
      ? (d.safety_score || 0)
      : Math.max(0,(d.capacity||100)-(d.crowd_count||0));
    if (val > bestVal) { bestVal = val; bestKey = key; }
  }

  if (bestKey && data[bestKey]) {
    const b = data[bestKey], free = Math.max(0,(b.capacity||100)-(b.crowd_count||0));
    if (el('rec-name')) el('rec-name').textContent = `${ta?'சிறந்த மண்டலம்':'Best Zone'}: ${b.name} — ${to10(b.safety_score||0)}/10`;
    if (el('rec-tip'))  el('rec-tip').textContent  = (prioritySafe?(ta?'பாதுகாப்பான':'Safest'):(ta?'விரைவான':'Fastest')) + ` — ${free} ${ta?'இலவச இடங்கள்':'free spaces'}. ${(navTips[currentLang]||navTips.en)[bestKey]||''}`;
  } else if (closed) {
    if (el('rec-name')) el('rec-name').textContent = ta?'வளாகம் மூடப்பட்டுள்ளது':'Campus is closed';
    if (el('rec-tip'))  el('rec-tip').textContent  = ta?'காலை 6:00 மணிக்கு திறக்கும்':'Opens at 6:00 AM';
  }

  // Summary stats
  let totalPeople = 0, safeC = 0, danC = 0, scoreSum = 0, cnt = 0;
  CROWD_KEYS.forEach(k => {
    const d = data[k] || {}, score = d.safety_score||0;
    if (!closed) { const st = getStatus(score); if (st.label==='Safe') safeC++; if (st.label==='Danger') danC++; }
    totalPeople += (d.crowd_count||0); scoreSum += score; cnt++;
  });
  const avg = cnt ? Math.round(scoreSum/cnt) : 0, idxSt = getStatus(avg);
  if (el('safety-index')) { el('safety-index').textContent = closed?'🔒':to10(avg)+'/10'; el('safety-index').style.color = closed?'var(--text2)':idxSt.color; }
  if (el('safety-desc'))  el('safety-desc').textContent  = closed?(ta?'வளாகம் மூடப்பட்டுள்ளது':'Campus Closed'):idxSt.verdict;
  if (el('total-people')) el('total-people').textContent = closed?0:totalPeople;
  if (el('d-safe'))       el('d-safe').textContent       = closed?'—':safeC;
  if (el('d-danger'))     el('d-danger').textContent     = closed?'—':danC;

  const grid = el('crowd-cards-grid');
  if (!grid) return;
  if (!data || !Object.keys(data).length) {
    grid.innerHTML = '<div class="load-ph"><div class="spinner"></div><p>Loading...</p></div>'; return;
  }

  const foodZones    = ['canteen','juice_corner','cafe','dining_hall'];
  const nonFoodZones = ['main_gate','library','auditorium','sports_zone'];

  // Sort each group: danger first
  const sortByDanger = arr => [...arr].sort((a,b) => {
    const sa = (data[a]||{}).safety_score||100, sb = (data[b]||{}).safety_score||100;
    return sa - sb;
  });

  let html = '';
  const anyFood = foodZones.some(k => data[k]);
  if (anyFood) {
    html += `<div style="grid-column:1/-1;margin-bottom:0.5rem;padding:0.5rem 0;border-bottom:1px solid var(--border)">
      <h3 style="font-size:0.88rem;font-weight:700;color:var(--orange)">🍽 Food & Refreshment Zones</h3>
      <p style="font-size:0.72rem;color:var(--text2);margin-top:2px">${ta?'12:30–2:00 PM மதிய உணவு உச்சம்':'Lunch peak 12:30–2:00 PM · Break peak 10:30–11:00 AM'}</p>
    </div>`;
    sortByDanger(foodZones).forEach(k => { if (data[k]) html += buildCard(k,data[k],k===bestKey,false); });
  }

  const anyOther = nonFoodZones.some(k => data[k]);
  if (anyOther) {
    html += `<div style="grid-column:1/-1;margin:1rem 0 0.5rem;padding:0.5rem 0;border-bottom:1px solid var(--border)">
      <h3 style="font-size:0.88rem;font-weight:700;color:var(--cyan)">🏛 Campus Zones</h3>
      <p style="font-size:0.72rem;color:var(--text2);margin-top:2px">${ta?'முக்கிய வாயில், நூலகம், ஆடிட்டோரியம், விளையாட்டு மண்டலம்':'Main Gate, Library, Auditorium, Sports Complex'}</p>
    </div>`;
    sortByDanger(nonFoodZones).forEach(k => { if (data[k]) html += buildCard(k,data[k],k===bestKey,false); });
  }

  grid.innerHTML = html || '<div class="load-ph"><p>No crowd data yet.</p></div>';
}

// ── ADMIN PAGE ────────────────────────────────────────────────
function renderAdmin(data) {
  const el = id => document.getElementById(id);
  if (el('admin-time-badge')) el('admin-time-badge').textContent = 'SECE Campus | ' + getTimePeriodLabel();

  let totalFreeParking = 0, totalPeople = 0, danC = 0;
  PARKING_KEYS.forEach(k => {
    const d = data[k]||{};
    totalFreeParking += Math.max(0,(d.capacity||0)-(d.crowd_count||0));
  });
  Object.values(data).forEach(d => {
    totalPeople += (d.crowd_count||0);
    if (getStatus(d.safety_score||0).label==='Danger') danC++;
  });

  if (el('adm-total'))  el('adm-total').textContent  = Object.keys(data).length||'—';
  if (el('adm-pfree'))  el('adm-pfree').textContent  = totalFreeParking||'—';
  if (el('adm-people')) el('adm-people').textContent = totalPeople||'—';
  if (el('adm-danger')) el('adm-danger').textContent = danC||'—';

  // Danger panel — shows only when red zones exist
  const h = getCurrentHour();
  const dangerPanel = el('danger-panel');
  const dangerList  = el('danger-zones-list');
  if (dangerPanel && dangerList) {
    const dangerZones = Object.entries(data).filter(([,d]) => getStatus(d.safety_score||0).label==='Danger');
    if (dangerZones.length > 0 && isCampusOpen()) {
      dangerPanel.style.display = 'block';
      dangerList.innerHTML = dangerZones.map(([key,d]) => {
        const pct = d.capacity ? Math.round((d.crowd_count/d.capacity)*100) : 0;
        const tip = getRedTip(key, pct, h, false);
        return `<div class="danger-zone-row">
          <span class="dz-name">🚨 ${d.name}</span>
          <span class="dz-count">${d.crowd_count}/${d.capacity}</span>
          <span class="dz-pct">${pct}% Full</span>
          <span class="dz-tip">${tip}</span>
        </div>`;
      }).join('');
    } else {
      dangerPanel.style.display = 'none';
    }
  }

  const grid = el('admin-cards-grid');
  if (!grid) return;

  // Sort all zones: danger first
  const allKeys = Object.keys(data).sort((a,b) => {
    const sa = (data[a]||{}).safety_score||100, sb = (data[b]||{}).safety_score||100;
    return sa - sb;
  });
  let html = '';
  allKeys.forEach(k => { html += buildCard(k,data[k],false,PARKING_KEYS.includes(k)); });
  grid.innerHTML = html || '<div class="load-ph"><p>No data.</p></div>';
}

// ── HOME STATS ────────────────────────────────────────────────
function updateHomeStats(data) {
  const closed = !isCampusOpen(), el = id => document.getElementById(id);
  let totalFreeParking = 0, totalPeople = 0, danC = 0, totalZones = 0;
  PARKING_KEYS.forEach(k => {
    const d = data[k]||{};
    totalFreeParking += Math.max(0,(d.capacity||0)-(d.crowd_count||0));
  });
  Object.keys(data).forEach(k => {
    totalZones++;
    const d = data[k];
    totalPeople += (d.crowd_count||0);
    if (getStatus(d.safety_score||0).label==='Danger') danC++;
  });

  if (el('hs-total'))     el('hs-total').textContent     = totalZones||'—';
  if (el('hs-park-free')) el('hs-park-free').textContent = closed?'—':totalFreeParking;
  if (el('hs-crowd'))     el('hs-crowd').textContent     = closed?'—':totalPeople;
  if (el('hs-danger'))    el('hs-danger').textContent    = closed?'—':danC;

  const pA = data['parking_a']||{}, pB = data['parking_b']||{};
  const pFree  = Math.max(0,(pA.capacity||150)-(pA.crowd_count||0)) + Math.max(0,(pB.capacity||200)-(pB.crowd_count||0));
  const pTotal = (pA.capacity||150)+(pB.capacity||200);
  const pPct   = pTotal ? Math.round(((pTotal-pFree)/pTotal)*100) : 0;
  const parkEl = el('dp-park-stats');
  if (parkEl) parkEl.textContent = closed ? 'Campus closed'
    : pPct >= 85 ? `⚠ ${pPct}% full — ${pFree} slots remaining`
    : `✅ ${pFree} free slots (${100-pPct}% available)`;

  let crowdDanger = 0, crowdSafe = 0;
  CROWD_KEYS.forEach(k => {
    const st = getStatus((data[k]||{}).safety_score||0);
    if (st.label==='Safe')   crowdSafe++;
    if (st.label==='Danger') crowdDanger++;
  });
  const crowdEl = el('dp-crowd-stats');
  if (crowdEl) crowdEl.textContent = closed ? 'Campus closed'
    : crowdDanger > 0 ? `🚨 ${crowdDanger} zone(s) in RED ALERT — check monitor`
    : `✅ ${crowdSafe} zones safe right now`;
}

// ── PRIORITY TOGGLE ───────────────────────────────────────────
function applyPriority() {
  prioritySafe = document.getElementById('pri-toggle').checked;
  document.getElementById('lbl-speed').classList.toggle('on', !prioritySafe);
  document.getElementById('lbl-safety').classList.toggle('on',  prioritySafe);
  document.getElementById('tbar-result').textContent = prioritySafe
    ? (currentLang==='ta' ? 'பாதுகாப்பான மண்டலத்தை காட்டுகிறது' : 'Showing safest zone')
    : (currentLang==='ta' ? 'விரைவான இடம் காட்டுகிறது' : 'Showing fastest spot');
  renderCrowd(allData);
}

// ── ALERT SYSTEM ──────────────────────────────────────────────
function checkAlert(data) {
  const banner    = document.getElementById('alert-banner');
  const alertText = document.getElementById('alert-text');
  const alertIcon = document.getElementById('alert-icon');
  const ta = currentLang === 'ta';

  if (!isCampusOpen()) { banner.style.display = 'none'; return; }

  const h    = getCurrentHour();
  const pA   = data['parking_a']||{}, pB = data['parking_b']||{};
  const pAPct  = pA.capacity ? Math.round((pA.crowd_count||0)/pA.capacity*100) : 0;
  const pBPct  = pB.capacity ? Math.round((pB.crowd_count||0)/pB.capacity*100) : 0;
  const pAFree = Math.max(0,(pA.capacity||150)-(pA.crowd_count||0));
  const pBFree = Math.max(0,(pB.capacity||200)-(pB.crowd_count||0));

  // Collect all alerts with priority
  const alerts = [];

  for (const key in data) {
    const d   = data[key];
    const cap = d.capacity||1;
    const pct = Math.round(((d.crowd_count||0)/cap)*100);
    const name = d.name||key;

    if (pct < 75) continue; // Only alert if > 75% full

    const sev75  = pct >= 90 ? (ta?'🔴 அவசரநிலை':'🔴 EMERGENCY') : pct >= 80 ? (ta?'🟠 எச்சரிக்கை':'🟠 WARNING') : (ta?'🟡 கவனம்':'🟡 ALERT');
    const pri = pct >= 90 ? 1 : pct >= 80 ? 2 : 3;

    // Food zone lunch peak
    if (['canteen','juice_corner','cafe','dining_hall'].includes(key) && h >= 12.0 && h < 14.0) {
      const adv = pct >= 90
        ? (ta ? 'மாலை 2 மணிக்கு பிறகு வாருங்கள்.' : 'Visit after 2:00 PM.')
        : (ta ? 'சற்று காத்திருங்கள்.' : 'Short wait recommended.');
      alerts.push({ p: pri, level:'red',
        msg: ta ? `🍽 ${sev75}: ${name} மதிய உணவு உச்சம்! ${d.crowd_count}/${cap} (${pct}%). ${adv}`
                : `🍽 ${sev75}: ${name} LUNCH PEAK — ${d.crowd_count}/${cap} (${pct}%). ${adv}` });
    }
    // Break time food rush
    else if (['juice_corner','cafe'].includes(key) && h >= 10.5 && h < 11.0) {
      alerts.push({ p: pri+3, level:'amber',
        msg: ta ? `☕ ${name} இடைவேளை நேரத்தில் நிரம்புகிறது (${pct}%). சிறிது காத்திருங்கள்.`
                : `☕ ${name} filling at BREAK TIME (${pct}%). Expect a short queue.` });
    }
    // Morning arrival at gate
    else if (key === 'main_gate' && h >= 7.5 && h < 9.5) {
      alerts.push({ p: pri, level: pct>=88?'red':'amber',
        msg: ta ? `🚪 ${sev75}: ${name} காலை வருகை உச்சம்! ${d.crowd_count}/${cap} (${pct}%). | 🅿 A:${pAFree} B:${pBFree} இடங்கள்`
                : `🚪 ${sev75}: ${name} MORNING PEAK — ${d.crowd_count}/${cap} (${pct}%). | 🅿 A:${pAFree} B:${pBFree} slots free` });
    }
    // Departure at gate
    else if (key === 'main_gate' && h >= 16.0 && h < 17.5) {
      alerts.push({ p: pri, level: pct>=88?'red':'amber',
        msg: ta ? `🚪 ${sev75}: ${name} புறப்பாடு உச்சம்! ${pct}%. | 🅿 நிறுத்துமிடம் காலியாகுகிறது — A:${pAFree} B:${pBFree} இடங்கள்`
                : `🚪 ${sev75}: ${name} DEPARTURE PEAK — ${pct}%. | 🅿 Parking opening up — A:${pAFree} B:${pBFree} free` });
    }
    // Parking full 9:30AM–4PM
    else if (['parking_a','parking_b'].includes(key) && h >= 9.5 && h < 16.0) {
      const busNote = ta ? ' 🚌 கல்லூரி பேருந்துகள் நிறுத்தப்பட்டுள்ளன.' : ' 🚌 College buses parked in designated bays.';
      const altMsg  = ta ? ' 🗺 மாற்று நிறுத்துமிடம் பக்க பலகையில் காட்டப்பட்டுள்ளது.'
                         : ' 🗺 Alternate parking shown on Parking page.';
      alerts.push({ p: pri+1, level: (pAPct>=90&&pBPct>=90)?'red':'amber',
        msg: ta ? `🅿 ${sev75}: A தொகுதி ${pAPct}% | B தொகுதி ${pBPct}%.${busNote}${altMsg}`
                : `🅿 ${sev75}: Block A:${pAPct}% | Block B:${pBPct}% full.${busNote}${altMsg}` });
    }
    // Library/Auditorium event
    else if (['library','auditorium'].includes(key)) {
      alerts.push({ p: pri+4, level:'amber',
        msg: ta ? `📢 ${name} கூட்டமாக உள்ளது (${pct}%) — நிகழ்ச்சி நடக்கலாம்.`
                : `📢 ${name} unusually busy (${pct}%) — event/session may be ongoing.` });
    }
    // Generic danger for any other zone
    else {
      alerts.push({ p: pri+5, level:'red',
        msg: ta ? `🚨 ${sev75}: ${name} (${pct}%) — ${d.crowd_count}/${cap}`
                : `🚨 ${sev75}: ${name} (${pct}% full) — ${d.crowd_count}/${cap} people` });
    }
  }

  if (alerts.length > 0) {
    alerts.sort((a,b) => a.p - b.p);
    const top = alerts[0];
    alertText.textContent = top.msg;
    alertIcon.textContent = top.level === 'red' ? '🚨' : '⚠';
    banner.style.display  = 'flex';
    banner.className      = `alert-banner${top.level === 'amber' ? ' alert-amber' : ''}`;
    if (alerts.length > 1) {
      alertText.textContent += ` (+${alerts.length-1} more zone${alerts.length>2?'s':''} affected)`;
    }
  } else {
    // All clear
    const hasData = Object.keys(data).length > 0;
    if (hasData && isCampusOpen()) {
      const tp = Object.values(data).reduce((s,d)=>s+(d.crowd_count||0),0);
      const parkSt = pAPct >= 85 && pBPct >= 85 ? (ta?'⚠ நிறுத்துமிடம் நிரம்பியது':'⚠ Parking nearly full')
        : (ta?`✅ நிறுத்துமிடம் கிடைக்கிறது (${pAFree+pBFree} இடங்கள்)`:`✅ Parking available (${pAFree+pBFree} free)`);
      alertText.textContent = ta
        ? `✅ வளாகம் பாதுகாப்பானது — ${tp} மக்கள் வளாகத்தில். | ${parkSt}`
        : `✅ All Clear — ${tp} people on campus. | ${parkSt}`;
      alertIcon.textContent = '✅';
      banner.style.display  = 'flex';
      banner.className      = 'alert-banner alert-green';
    } else {
      banner.style.display = 'none';
    }
  }
}

// ── TICKER ────────────────────────────────────────────────────
function updateTicker(data) {
  const closed = !isCampusOpen(), ta = currentLang === 'ta';
  let danC = 0, safeC = 0, totalZ = Object.keys(data).length;
  Object.values(data).forEach(d => {
    const st = getStatus(d.safety_score||0);
    if (st.label==='Danger') danC++;
    if (st.label==='Safe')   safeC++;
  });
  const dot = document.querySelector('.ticker-dot');
  if (dot) dot.style.background = danC > 0 ? 'var(--red)' : 'var(--green)';
  const status = closed ? (ta?'🔒 மூடப்பட்டது':'🔒 CLOSED')
    : danC > 0 ? (ta?`🚨 ${danC} மண்டலங்கள் சிவப்பு எச்சரிக்கையில்`:`🚨 ${danC} zone(s) RED ALERT`)
    : safeC === totalZ ? (ta?'✅ அனைத்தும் சரி':'✅ All Clear')
    : (ta?'🟡 கவனம்':'🟡 Caution');
  document.getElementById('ticker-text').textContent = `${ta?'வளாகம்':'Campus'}: ${status} | ${getTimePeriodLabel()}`;
}

// ── REFRESH ALL ───────────────────────────────────────────────
function refreshAll() {
  renderParking(allData);
  renderCrowd(allData);
  updateHomeStats(allData);
  checkAlert(allData);
  updateTicker(allData);
  if (isAdmin) renderAdmin(allData);
}

// ── AI GUIDE ──────────────────────────────────────────────────
function aiQuick(btn) {
  const q = btn.getAttribute('data-' + currentLang) || btn.textContent;
  document.getElementById('ai-input').value = q; sendAI();
}
function sendAI() {
  const input = document.getElementById('ai-input'), q = input.value.trim();
  if (!q) return; input.value = '';
  const chat = document.getElementById('ai-chat');
  chat.innerHTML += `<div class="ai-msg user"><div class="ai-avatar">👤</div><div class="ai-bubble">${q}</div></div>`;
  chat.scrollTop = chat.scrollHeight;
  setTimeout(() => {
    const a = getAIAnswer(q.toLowerCase());
    chat.innerHTML += `<div class="ai-msg bot"><div class="ai-avatar">🤖</div><div class="ai-bubble">${a}</div></div>`;
    chat.scrollTop = chat.scrollHeight;
  }, 600);
}

function getAIAnswer(q) {
  const ta = currentLang === 'ta', closed = !isCampusOpen(), h = getCurrentHour();
  if (closed) return ta
    ? `🔒 வளாகம் இப்போது மூடப்பட்டுள்ளது.\nவாயில் திறக்கும்: காலை 6:00 மணி`
    : `🔒 Campus is closed right now.\nGate opens at 6:00 AM.`;
  if (!allData || !Object.keys(allData).length) return ta ? 'தரவு ஏற்றப்படுகிறது...' : 'Data loading...';

  const pA = allData['parking_a']||{}, pB = allData['parking_b']||{};
  const pAPct  = pA.capacity ? Math.round((pA.crowd_count||0)/pA.capacity*100) : 0;
  const pBPct  = pB.capacity ? Math.round((pB.crowd_count||0)/pB.capacity*100) : 0;
  const pAFree = Math.max(0,(pA.capacity||150)-(pA.crowd_count||0));
  const pBFree = Math.max(0,(pB.capacity||200)-(pB.crowd_count||0));
  const cn = allData['canteen']||{}, jc = allData['juice_corner']||{}, cf = allData['cafe']||{}, dh = allData['dining_hall']||{};
  const lib = allData['library']||{}, aud = allData['auditorium']||{};

  if (q.includes('park') || q.includes('நிறுத்து')) {
    const bothFull = pAPct >= 85 && pBPct >= 85;
    const alts = ALTERNATE_PARKING[currentLang]||ALTERNATE_PARKING.en;
    const altText = alts.slice(0,2).map(a=>`• ${a.name} (${a.distance})`).join('\n');
    if (bothFull) return ta
      ? `🅿 இரண்டு தொகுதிகளும் கிட்டத்தட்ட நிரம்பியது!\n• A தொகுதி: ${pAPct}% (${pAFree} இடங்கள்)\n• B தொகுதி: ${pBPct}% (${pBFree} இடங்கள்)\n\n🗺 மாற்று இடங்கள்:\n${altText}\n\n💡 மாலை 4:30 மணிக்கு பிறகு நிறுத்துமிடம் கிடைக்கும்.`
      : `🅿 Both parking lots nearly full!\n• Block A: ${pAPct}% full (${pAFree} slots)\n• Block B: ${pBPct}% full (${pBFree} slots)\n\n🗺 Alternate zones:\n${altText}\n\n💡 Lots clear after 4:30 PM as students depart.`;
    return ta
      ? `🅿 நிறுத்துமிட நிலை:\n• A தொகுதி: ${pAPct}% — ${pAFree} இலவச இடங்கள்\n• B தொகுதி: ${pBPct}% — ${pBFree} இலவச இடங்கள்\n💡 காலை 8 மணிக்கு முன்பு அல்லது மாலை 5 மணிக்கு பிறகு வர முயற்சிக்கவும்.`
      : `🅿 Parking Status:\n• Block A: ${pAPct}% full — ${pAFree} free slots\n• Block B: ${pBPct}% full — ${pBFree} free slots\n💡 Arrive before 8 AM or after 5 PM for best availability.`;
  }

  if (q.includes('library') || q.includes('நூலகம்')) {
    const libPct = lib.capacity ? Math.round((lib.crowd_count||0)/lib.capacity*100) : 0;
    const st = getStatus(lib.safety_score||0);
    return ta
      ? `📚 நூலகம்: ${st.label} (${libPct}%)\n• ${lib.crowd_count||0}/${lib.capacity||60} மக்கள்\n💡 வகுப்பு நேரங்களில் படிப்படியாக நிரம்பும். மதிய உணவு நேரம் (12:30–2PM) மற்றும் மாலை 9-11AM அமைதியாக இருக்கும்.`
      : `📚 Library: ${st.label} (${libPct}%)\n• ${lib.crowd_count||0}/${lib.capacity||60} people\n💡 Fills gradually during class hours. Quietest during lunch (12:30–2PM) and mornings 9–11AM.`;
  }

  if (q.includes('auditorium') || q.includes('ஆடிட்டோரியம்')) {
    const audPct = aud.capacity ? Math.round((aud.crowd_count||0)/aud.capacity*100) : 0;
    const st = getStatus(aud.safety_score||0);
    const eventNote = audPct > 30
      ? (ta ? '🎭 தற்போது நிகழ்ச்சி நடக்கலாம்.' : '🎭 An event/seminar appears to be in progress.')
      : (ta ? '✅ தற்போது காலியாக உள்ளது.' : '✅ Currently near-empty.');
    return ta
      ? `🎭 ஆடிட்டோரியம்: ${st.label} (${audPct}%)\n• ${aud.crowd_count||0}/${aud.capacity||300} மக்கள்\n${eventNote}`
      : `🎭 Auditorium: ${st.label} (${audPct}%)\n• ${aud.crowd_count||0}/${aud.capacity||300} people\n${eventNote}`;
  }

  if (q.includes('event') || q.includes('function') || q.includes('நிகழ்வு')) {
    const alts = ALTERNATE_PARKING[currentLang]||ALTERNATE_PARKING.en;
    return ta
      ? `🎭 நிகழ்வின்போது:\n${alts.map((a,i)=>`${i+1}. ${a.name}\n   📍 ${a.distance} | ${a.capacity}\n   ${a.note}`).join('\n\n')}\n\n🚗 பாதுகாப்பு ஆட்கள் வழிகாட்டுவார்கள்.`
      : `🎭 During events:\n${alts.map((a,i)=>`${i+1}. ${a.name}\n   📍 ${a.distance} | ${a.capacity}\n   ${a.note}`).join('\n\n')}\n\n🚗 Security staff will guide you on event days.`;
  }

  if (q.includes('food') || q.includes('eat') || q.includes('lunch') || q.includes('உணவ') || q.includes('சாப்பிட')) {
    const cnPct = cn.capacity ? Math.round((cn.crowd_count||0)/cn.capacity*100) : 0;
    const jcPct = jc.capacity ? Math.round((jc.crowd_count||0)/jc.capacity*100) : 0;
    const cfPct = cf.capacity ? Math.round((cf.crowd_count||0)/cf.capacity*100) : 0;
    const dhPct = dh.capacity ? Math.round((dh.crowd_count||0)/dh.capacity*100) : 0;
    const adv = h >= 12.5 && h < 13.5
      ? (ta ? '🔴 உச்ச நேரம்! மாலை 2 மணிக்கு பிறகு வாருங்கள்.' : '🔴 PEAK HOUR! Visit after 2:00 PM.')
      : h >= 12.0 && h < 14.0 ? (ta ? 'கூட்டம் அதிகம். சற்று காத்திருங்கள்.' : 'Very busy. Short wait expected.')
      : (ta ? 'நுழைவதற்கு நல்ல நேரம்!' : 'Good time to visit!');
    return ta
      ? `🍽 உணவக நிலை:\n• உணவகம்: ${cnPct}% நிரம்பியது\n• Juice Corner: ${jcPct}% நிரம்பியது\n• Cafe: ${cfPct}% நிரம்பியது\n• சாப்பாட்டு அரங்கம்: ${dhPct}% நிரம்பியது\n\n${adv}\n\n💡 சிறந்த நேரம்: காலை 8-9, பிற்பகல் 2:30-4`
      : `🍽 Food Zone Status:\n• Canteen: ${cnPct}% full\n• Juice Corner: ${jcPct}% full\n• Cafe: ${cfPct}% full\n• Dining Hall: ${dhPct}% full\n\n${adv}\n\n💡 Best times: 8–9AM, 2:30–4PM`;
  }

  if (q.includes('canteen') || q.includes('உணவகம்')) {
    const pct = cn.capacity ? Math.round((cn.crowd_count||0)/cn.capacity*100) : 0;
    const st  = getStatus(cn.safety_score||0);
    return ta
      ? `🍽 உணவகம்: ${st.label} (${pct}%)\n• ${cn.crowd_count||0}/${cn.capacity||120} மக்கள்\n💡 சிறந்த நேரம்: காலை 8-9, பிற்பகல் 2:30-4 (12:30-1:30 தவிர்க்கவும்)`
      : `🍽 Main Canteen: ${st.label} (${pct}%)\n• ${cn.crowd_count||0}/${cn.capacity||120} people\n💡 Best times: 8–9AM, 2:30–4PM (avoid 12:30–1:30PM)`;
  }

  if (q.includes('all') || q.includes('status') || q.includes('அனைத்து')) {
    let r = ta ? `📊 அனைத்து மண்டல நிலை | ${getTimePeriodLabel()}\n\n🅿 நிறுத்துமிடம்:\n`
               : `📊 All Zone Status | ${getTimePeriodLabel()}\n\n🅿 Parking:\n`;
    PARKING_KEYS.forEach(k => {
      if (allData[k]) { const d=allData[k], st=getStatus(d.safety_score||0);
        r += `• ${d.name}: ${st.label} (${to10(d.safety_score||0)}/10) — ${Math.max(0,(d.capacity||0)-(d.crowd_count||0))} ${ta?'இடங்கள்':'free'}\n`; }
    });
    r += ta?'\n🍽 உணவக மண்டலங்கள்:\n':'\n🍽 Food Zones:\n';
    ['canteen','juice_corner','cafe','dining_hall'].forEach(k => {
      if (allData[k]) { const d=allData[k], st=getStatus(d.safety_score||0);
        const pct = d.capacity?Math.round((d.crowd_count||0)/d.capacity*100):0;
        r += `• ${d.name}: ${st.label} (${to10(d.safety_score||0)}/10) ${pct>=75?'🚨':''} — ${d.crowd_count||0}/${d.capacity||100}\n`; }
    });
    r += ta?'\n🏛 வளாக மண்டலங்கள்:\n':'\n🏛 Campus Zones:\n';
    ['main_gate','library','auditorium','sports_zone'].forEach(k => {
      if (allData[k]) { const d=allData[k], st=getStatus(d.safety_score||0);
        const pct = d.capacity?Math.round((d.crowd_count||0)/d.capacity*100):0;
        r += `• ${d.name}: ${st.label} (${to10(d.safety_score||0)}/10) ${pct>=75?'🚨':''} — ${d.crowd_count||0}/${d.capacity||100}\n`; }
    });
    return r;
  }

  if (q.includes('time') || q.includes('best') || q.includes('arrive') || q.includes('சிறந்த')) {
    return ta
      ? `🕐 SECE சிறந்த நேரங்கள்:\n🅿 நிறுத்துமிடம்: காலை 7–8 அல்லது மாலை 5+\n🍽 உணவகம்: காலை 8-9, பிற்பகல் 2:30-4 (12:30-1:30 தவிர்க்கவும்)\n☕ Juice/Cafe: காலை 8-9, பிற்பகல் 2+ (10:30-11 இடைவேளையில் கூட்டம்)\n📚 நூலகம்: மதிய உணவு நேரம் (12:30-2PM) அமைதியாக\n🏟 ஆடிட்டோரியம்: நிகழ்ச்சி அட்டவணை சரிபார்க்கவும்\n\n🔒 வாயில் நேரம்: காலை 6:00 – மாலை 8:00`
      : `🕐 Best times at SECE:\n🅿 Parking: 7–8AM (before fill) or after 5PM\n🍽 Canteen/Dining: 8–9AM, 2:30–4PM (avoid 12:30–1:30PM)\n☕ Juice/Cafe: 8–9AM, after 2PM (busy at 10:30–11AM break)\n📚 Library: Quietest during lunch 12:30–2PM\n🏟 Auditorium: Check notice board for session schedule\n\n🔒 Gate hours: 6:00 AM – 8:00 PM`;
  }

  return ta
    ? `🤖 இதற்கு உதவ முடியும்:\n• "நிறுத்துமிட இடம் உள்ளதா?" — நேரலை நிறுத்துமிட நிலை\n• "உணவக நிலை என்ன?" — அனைத்து உணவக மண்டலங்களும்\n• "நிகழ்வின்போது எங்கே நிறுத்துவது?" — மாற்று இடங்கள்\n• "வருவதற்கான சிறந்த நேரம்?" — நேர பரிந்துரை\n• "அனைத்து மண்டல நிலை" — முழு கண்ணோட்டம்\n• "நூலகம் / ஆடிட்டோரியம்" — குறிப்பிட்ட மண்டல நிலை`
    : `🤖 I can help with:\n• "Is parking available?" — live parking status\n• "What is food zone status?" — all 4 food zones\n• "Where to park during an event?" — alternate zones\n• "Best time to arrive?" — timing advice\n• "Show all zone status" — full overview with 🚨 markers\n• "Library / Auditorium" — specific zone status`;
}

function toggleFaq(el) { el.classList.toggle('open'); }

// ── REPORTS ───────────────────────────────────────────────────
function submitReport() {
  const zone  = document.getElementById('f-zone').value;
  const issue = document.getElementById('f-issue').value;
  const name  = document.getElementById('f-name').value;
  const ta    = currentLang === 'ta';
  if (!zone || !issue || !name) {
    alert(ta?'அனைத்து புலங்களையும் நிரப்பவும்.':'Please fill in Zone, Issue, and Name.'); return;
  }
  db.ref('reports').push({
    zone, issue, name,
    roll:      document.getElementById('f-roll').value || 'Not provided',
    message:   document.getElementById('f-msg').value  || 'No description',
    timestamp: new Date().toLocaleString(),
    status:    'Pending'
  }).then(() => {
    const s = document.getElementById('form-success');
    s.style.display = 'block';
    s.textContent = ta
      ? '✅ புகார் சமர்ப்பிக்கப்பட்டது! நிர்வாகி விரைவில் மதிப்பாய்வு செய்வார்.'
      : '✅ Report submitted! Admin will review it shortly.';
    ['f-zone','f-issue','f-name','f-roll','f-msg'].forEach(i=>{document.getElementById(i).value='';});
  }).catch(()=>alert(ta?'சமர்ப்பிப்பு தோல்வியடைந்தது.':'Submission failed.'));
}

function loadReports() {
  const c = document.getElementById('reports-list');
  if (!c) return;
  c.innerHTML = '<div class="load-ph"><div class="spinner"></div><p>Loading...</p></div>';
  db.ref('reports').on('value', function(snap) {
    const data = snap.val();
    if (!data) { c.innerHTML = '<p style="color:var(--text2);text-align:center;padding:1rem">No reports yet.</p>'; document.getElementById('report-count').textContent='0 pending'; return; }
    const reports = Object.entries(data).reverse();
    const pending = reports.filter(([,r])=>(r.status||'Pending')==='Pending').length;
    document.getElementById('report-count').textContent = pending + ' pending';
    c.innerHTML = reports.map(([key,r]) => `
    <div class="report-card">
      <div class="report-head">
        <div><span class="report-zone">📍 ${r.zone}</span><span class="report-issue">${r.issue}</span></div>
        <span class="report-status status-${(r.status||'Pending').toLowerCase()}">${r.status||'Pending'}</span>
      </div>
      <div class="report-meta">
        <span>👤 ${r.name}${r.roll&&r.roll!=='Not provided'?' ('+r.roll+')':''}</span>
        <span>🕐 ${r.timestamp}</span>
      </div>
      ${r.message&&r.message!=='No description'?`<p class="report-msg">"${r.message}"</p>`:''}
      <div class="report-actions">
        <button class="rpt-btn rpt-resolve" onclick="updateReportStatus('${key}','Resolved')">✅ Resolved</button>
        <button class="rpt-btn rpt-dismiss" onclick="updateReportStatus('${key}','Dismissed')">✕ Dismiss</button>
      </div>
    </div>`).join('');
  });
}
function updateReportStatus(key, status) { db.ref('reports/'+key).update({status}); }

// ── FIREBASE LISTENER ─────────────────────────────────────────
db.ref('locations').on('value',
  function(snapshot) {
    allData = snapshot.val() || {};
    const now = new Date().toLocaleTimeString();
    document.getElementById('ticker-time').textContent = '🕐 ' + now;
    refreshAll();
  },
  function() {
    ['park-cards-grid','crowd-cards-grid'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = '<div class="load-ph"><p style="color:var(--red)">Connection error. Please check your network.</p></div>';
    });
  }
);

// Refresh time-based closed/open state every 60 seconds
setInterval(() => { refreshAll(); }, 60000);