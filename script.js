/* ============================================================
   LifeLine — Emergency Hospital Locator
   script.js — Core application logic
   ============================================================ */

'use strict';

/* ---- App State ---- */
const State = {
  map: null,
  userMarker: null,
  hospitalMarkers: [],
  hospitals: [],
  savedHospitals: JSON.parse(localStorage.getItem('lifeline_saved') || '[]'),
  userLat: null,
  userLng: null,
  isFetching: false,
  isDark: !document.body.classList.contains('light-mode'),
};

/* ---- DOM References ---- */
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

const DOM = {
  navbar:          $('#navbar'),
  btnLocate:       $('#btnLocate'),
  btnViewMap:      $('#btnViewMap'),
  btnSearch:       $('#btnSearch'),
  locationSearch:  $('#locationSearch'),
  searchSuggestions: $('#searchSuggestions'),
  hospitalCards:   $('#hospitalCards'),
  emptyState:      $('#emptyState'),
  listLoading:     $('#listLoading'),
  map:             $('#map'),
  sortSelect:      $('#sortSelect'),
  statHospitals:   $('#statHospitals'),
  statNearest:     $('#statNearest'),
  btnRecenter:     $('#btnRecenter'),
  btnRefresh:      $('#btnRefresh'),
  symptomsInput:   $('#symptomsInput'),
  btnTriage:       $('#btnTriage'),
  triageResult:    $('#triageResult'),
  quickTags:       $$('.quick-tag'),
  savedList:       $('#savedList'),
  emptySaved:      $('#emptySaved'),
  emergencyFab:    $('#emergencyFab'),
  emergencyNavBtn: $('#emergencyNavBtn'),
  bnavSOS:         $('#bnavSOS'),
  emergencyModal:  $('#emergencyModal'),
  modalClose:      $('#modalClose'),
  modalLoading:    $('#modalLoading'),
  emergencyHospitals: $('#emergencyHospitals'),
  btnShareLoc:     $('#btnShareLoc'),
  toastContainer:  $('#toastContainer'),
  themeToggle:     $('#themeToggle'),
  sunIcon:         $('#sunIcon'),
  moonIcon:        $('#moonIcon'),
};

/* ============================================================
   INIT
   ============================================================ */
function init() {
  initMap();
  initNavbar();
  initTheme();
  initSearch();
  initTriage();
  initEmergency();
  initSaved();
  autoDetectLocation();
  initBottomNav();
}

/* ============================================================
   MAP INITIALIZATION
   ============================================================ */
function initMap() {
  // Default to India center if no location yet
  State.map = L.map('map', {
    center: [20.5937, 78.9629],
    zoom: 5,
    zoomControl: false,
    attributionControl: true,
  });

  // OpenStreetMap tiles
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19,
  }).addTo(State.map);

  // Custom zoom control position
  L.control.zoom({ position: 'bottomright' }).addTo(State.map);

  // Recenter + refresh
  DOM.btnRecenter?.addEventListener('click', () => {
    if (State.userLat) {
      State.map.setView([State.userLat, State.userLng], 14, { animate: true });
    } else {
      showToast('No location detected yet', 'warning');
    }
  });

  DOM.btnRefresh?.addEventListener('click', () => {
    if (State.userLat) {
      fetchHospitals(State.userLat, State.userLng);
    } else {
      showToast('Detect your location first', 'warning');
    }
  });
}

/* ============================================================
   NAVBAR — scroll behavior
   ============================================================ */
function initNavbar() {
  window.addEventListener('scroll', () => {
    if (window.scrollY > 20) {
      DOM.navbar.classList.add('scrolled');
    } else {
      DOM.navbar.classList.remove('scrolled');
    }
  }, { passive: true });
}

/* ============================================================
   THEME TOGGLE
   ============================================================ */
function initTheme() {
  const saved = localStorage.getItem('lifeline_theme');
  if (saved === 'light') setLight(true);

  DOM.themeToggle?.addEventListener('click', () => {
    const isLight = document.body.classList.toggle('light-mode');
    setLight(isLight);
    localStorage.setItem('lifeline_theme', isLight ? 'light' : 'dark');
  });
}
function setLight(isLight) {
  if (DOM.sunIcon && DOM.moonIcon) {
    DOM.sunIcon.style.display  = isLight ? 'none'  : 'block';
    DOM.moonIcon.style.display = isLight ? 'block' : 'none';
  }
}

/* ============================================================
   GEOLOCATION
   ============================================================ */
function autoDetectLocation() {
  if ('geolocation' in navigator) {
    showListLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => onLocationSuccess(pos.coords.latitude, pos.coords.longitude),
      (err) => {
        showListLoading(false);
        console.warn('Geolocation error:', err.message);
        showToast('Location access denied. Search a city above.', 'warning');
      },
      { timeout: 10000, enableHighAccuracy: true }
    );
  }
}

DOM.btnLocate?.addEventListener('click', () => {
  if (!('geolocation' in navigator)) {
    showToast('Geolocation not supported in this browser', 'error');
    return;
  }
  showToast('Detecting your location…', 'info');
  showListLoading(true);
  navigator.geolocation.getCurrentPosition(
    (pos) => onLocationSuccess(pos.coords.latitude, pos.coords.longitude),
    (err) => {
      showListLoading(false);
      showToast('Could not get location. Check permissions.', 'error');
    },
    { timeout: 8000, enableHighAccuracy: true }
  );
});

DOM.btnViewMap?.addEventListener('click', () => {
  document.getElementById('map-section').scrollIntoView({ behavior: 'smooth' });
});

function onLocationSuccess(lat, lng) {
  State.userLat = lat;
  State.userLng = lng;

  // Update map view
  State.map.setView([lat, lng], 14, { animate: true });

  // Place user marker
  if (State.userMarker) State.map.removeLayer(State.userMarker);
  const userIcon = L.divIcon({
    className: 'custom-h-marker',
    html: `<div class="marker-icon marker-user">
             <svg width="14" height="14" viewBox="0 0 24 24" fill="white"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="4" fill="rgba(255,255,255,0.5)"/></svg>
           </div>`,
    iconSize: [36, 36],
    iconAnchor: [18, 36],
  });
  State.userMarker = L.marker([lat, lng], { icon: userIcon })
    .addTo(State.map)
    .bindPopup('<div class="map-popup"><h4>📍 You are here</h4></div>');

  fetchHospitals(lat, lng);
}

/* ============================================================
   HAVERSINE DISTANCE
   ============================================================ */
function haversine(lat1, lng1, lat2, lng2) {
  const R = 6371; // Earth radius in km
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}
function toRad(deg) { return deg * (Math.PI / 180); }

/* ============================================================
   FETCH HOSPITALS — Overpass API
   ============================================================ */
async function fetchHospitals(lat, lng) {
  if (State.isFetching) return;
  State.isFetching = true;
  showListLoading(true);
  clearHospitalMarkers();

  const radius = 5000; // 5km
  // Overpass query: hospitals and clinics within radius
  const query = `
    [out:json][timeout:25];
    (
      node["amenity"="hospital"](around:${radius},${lat},${lng});
      way["amenity"="hospital"](around:${radius},${lat},${lng});
      node["amenity"="clinic"](around:${radius},${lat},${lng});
      node["healthcare"="hospital"](around:${radius},${lat},${lng});
    );
    out center;
  `;

  const url = `https://overpass-api.de/api/interpreter?data=${encodeURIComponent(query)}`;

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    const hospitals = parseOverpassResults(data.elements, lat, lng);
    State.hospitals = hospitals;

    renderHospitalList(hospitals);
    renderHospitalMarkers(hospitals);
    updateHeroStats(hospitals);
    showToast(`Found ${hospitals.length} hospitals nearby`, 'success');
  } catch (err) {
    console.error('Overpass fetch error:', err);
    showToast('Failed to fetch hospitals. Try again.', 'error');
    renderFallbackMessage();
  } finally {
    State.isFetching = false;
    showListLoading(false);
  }
}

function parseOverpassResults(elements, userLat, userLng) {
  const seen = new Set();
  return elements
    .map((el) => {
      const lat = el.lat ?? el.center?.lat;
      const lng = el.lon ?? el.center?.lon;
      if (!lat || !lng) return null;

      const name = el.tags?.name || el.tags?.['name:en'] || 'Unnamed Hospital';
      const id = `${name}_${lat.toFixed(4)}_${lng.toFixed(4)}`;
      if (seen.has(id)) return null;
      seen.add(id);

      const distance = haversine(userLat, userLng, lat, lng);
      const phone = el.tags?.phone || el.tags?.['contact:phone'] || null;
      const emergency = el.tags?.emergency === 'yes'
        ? 'open'
        : el.tags?.amenity === 'hospital'
          ? 'open'
          : 'unknown';

      return { id, name, lat, lng, distance, phone, emergency, tags: el.tags || {} };
    })
    .filter(Boolean)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 30); // Cap at 30 results
}

/* ============================================================
   RENDER HOSPITAL LIST
   ============================================================ */
function renderHospitalList(hospitals) {
  if (!hospitals.length) {
    DOM.hospitalCards.innerHTML = '';
    DOM.hospitalCards.appendChild(DOM.emptyState);
    DOM.emptyState.style.display = '';
    DOM.emptyState.querySelector('p').textContent = 'No hospitals found in 5km';
    return;
  }

  DOM.emptyState.style.display = 'none';
  DOM.hospitalCards.innerHTML = '';

  hospitals.forEach((h, i) => {
    const card = createHospitalCard(h, i);
    card.style.animationDelay = `${i * 60}ms`;
    card.classList.add('fade-in-up');
    DOM.hospitalCards.appendChild(card);
  });
}

function createHospitalCard(h, index) {
  const isSaved = State.savedHospitals.some((s) => s.id === h.id);
  const card = document.createElement('div');
  card.className = `h-card ${h.emergency === 'open' ? 'emergency-open' : ''}`;
  card.dataset.id = h.id;

  card.innerHTML = `
    <div class="h-card-top">
      <div class="h-card-icon">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
          <polyline points="9 22 9 12 15 12 15 22"/>
        </svg>
      </div>
      <span class="h-card-title">${escHtml(h.name)}</span>
      <button class="h-card-save ${isSaved ? 'saved' : ''}" data-id="${h.id}" aria-label="Save hospital">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="${isSaved ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2">
          <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
        </svg>
      </button>
    </div>
    <div class="h-card-meta">
      <span class="h-meta-chip">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M12 1v4M12 19v4M1 12h4M19 12h4"/></svg>
        ${h.distance.toFixed(2)} km
      </span>
      <span class="h-badge ${h.emergency}">${h.emergency === 'open' ? '✓ Emergency' : '? Status Unknown'}</span>
    </div>
    <div class="h-card-actions">
      <a href="https://www.google.com/maps/dir/?api=1&destination=${h.lat},${h.lng}" target="_blank" rel="noopener" class="h-action-btn h-action-nav">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg>
        Navigate
      </a>
      <a href="tel:${h.phone || '112'}" class="h-action-btn h-action-call">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.69 13 19.79 19.79 0 0 1 1.61 4.4 2 2 0 0 1 3.58 2.22h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L7.91 9.91a16 16 0 0 0 6.09 6.09l.92-.92a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7a2 2 0 0 1 1.72 2z"/></svg>
        ${h.phone ? 'Call' : 'Call 112'}
      </a>
    </div>
  `;

  // Click to pan map
  card.addEventListener('click', (e) => {
    if (e.target.closest('.h-card-save') || e.target.closest('.h-action-btn') || e.target.closest('a')) return;
    State.map.setView([h.lat, h.lng], 16, { animate: true });
    // Trigger popup
    const marker = State.hospitalMarkers.find((m) => m.options._id === h.id);
    if (marker) marker.openPopup();
    document.getElementById('map-section').scrollIntoView({ behavior: 'smooth' });
  });

  // Save button
  card.querySelector('.h-card-save').addEventListener('click', (e) => {
    e.stopPropagation();
    toggleSave(h, card.querySelector('.h-card-save'));
  });

  return card;
}

function renderFallbackMessage() {
  DOM.hospitalCards.innerHTML = '';
  DOM.emptyState.style.display = '';
  DOM.emptyState.querySelector('p').textContent = 'Network error. Please retry.';
  DOM.hospitalCards.appendChild(DOM.emptyState);
}

/* ============================================================
   RENDER MAP MARKERS
   ============================================================ */
function renderHospitalMarkers(hospitals) {
  clearHospitalMarkers();
  hospitals.forEach((h) => {
    const icon = L.divIcon({
      className: 'custom-h-marker',
      html: `<div class="marker-icon marker-hospital">
               <svg width="14" height="14" viewBox="0 0 24 24" fill="white">
                 <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
                 <polyline points="9 22 9 12 15 12 15 22" fill="rgba(255,255,255,0.4)"/>
               </svg>
             </div>`,
      iconSize: [36, 36],
      iconAnchor: [18, 36],
      popupAnchor: [0, -38],
    });

    const marker = L.marker([h.lat, h.lng], { icon, _id: h.id })
      .addTo(State.map)
      .bindPopup(`
        <div class="map-popup">
          <h4>${escHtml(h.name)}</h4>
          <p class="popup-dist">📍 ${h.distance.toFixed(2)} km away</p>
          <a href="https://www.google.com/maps/dir/?api=1&destination=${h.lat},${h.lng}" target="_blank" class="popup-btn">
            Open in Google Maps
          </a>
        </div>
      `);
    State.hospitalMarkers.push(marker);
  });

  // Draw 5km radius circle
  if (State.userLat) {
    L.circle([State.userLat, State.userLng], {
      radius: 5000,
      color: 'rgba(255,43,43,0.5)',
      fillColor: 'rgba(255,43,43,0.05)',
      fillOpacity: 0.1,
      weight: 1.5,
      dashArray: '8, 6',
    }).addTo(State.map);
  }
}

function clearHospitalMarkers() {
  State.hospitalMarkers.forEach((m) => State.map.removeLayer(m));
  State.hospitalMarkers = [];
}

/* ============================================================
   UPDATE HERO STATS
   ============================================================ */
function updateHeroStats(hospitals) {
  DOM.statHospitals.textContent = hospitals.length;
  if (hospitals.length > 0) {
    DOM.statNearest.textContent = hospitals[0].distance.toFixed(1);
  }
}

/* ============================================================
   SORT
   ============================================================ */
DOM.sortSelect?.addEventListener('change', () => {
  const val = DOM.sortSelect.value;
  const sorted = [...State.hospitals].sort((a, b) =>
    val === 'name'
      ? a.name.localeCompare(b.name)
      : a.distance - b.distance
  );
  renderHospitalList(sorted);
});

/* ============================================================
   LOCATION SEARCH — Nominatim
   ============================================================ */
function initSearch() {
  let debounceTimer;
  let suggestions = [];

  DOM.locationSearch?.addEventListener('input', (e) => {
    const q = e.target.value.trim();
    clearTimeout(debounceTimer);
    if (q.length < 3) {
      closeSuggestions();
      return;
    }
    debounceTimer = setTimeout(() => fetchSuggestions(q), 450);
  });

  DOM.btnSearch?.addEventListener('click', () => {
    const q = DOM.locationSearch?.value.trim();
    if (q) searchLocation(q);
  });

  DOM.locationSearch?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const q = DOM.locationSearch.value.trim();
      if (q) searchLocation(q);
    }
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.search-bar-wrapper')) closeSuggestions();
  });
}

async function fetchSuggestions(query) {
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=5&addressdetails=1`;
    const res = await fetch(url, {
      headers: { 'Accept-Language': 'en' }
    });
    const data = await res.json();
    renderSuggestions(data);
  } catch (err) {
    console.warn('Nominatim suggestion error:', err);
  }
}

function renderSuggestions(results) {
  if (!results.length) { closeSuggestions(); return; }
  DOM.searchSuggestions.innerHTML = results.map((r) => `
    <div class="suggestion-item" data-lat="${r.lat}" data-lng="${r.lon}">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/>
        <circle cx="12" cy="10" r="3"/>
      </svg>
      ${escHtml(r.display_name.split(',').slice(0, 3).join(', '))}
    </div>
  `).join('');
  DOM.searchSuggestions.classList.add('open');

  DOM.searchSuggestions.querySelectorAll('.suggestion-item').forEach((item) => {
    item.addEventListener('click', () => {
      const lat = parseFloat(item.dataset.lat);
      const lng = parseFloat(item.dataset.lng);
      DOM.locationSearch.value = item.textContent.trim();
      closeSuggestions();
      onLocationSuccess(lat, lng);
      document.getElementById('map-section').scrollIntoView({ behavior: 'smooth' });
    });
  });
}

async function searchLocation(query) {
  try {
    showToast('Searching location…', 'info');
    const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=1`;
    const res = await fetch(url, { headers: { 'Accept-Language': 'en' } });
    const data = await res.json();
    if (!data.length) { showToast('Location not found', 'error'); return; }
    const { lat, lon } = data[0];
    closeSuggestions();
    onLocationSuccess(parseFloat(lat), parseFloat(lon));
    document.getElementById('map-section').scrollIntoView({ behavior: 'smooth' });
  } catch (err) {
    showToast('Search failed. Check connection.', 'error');
  }
}

function closeSuggestions() {
  DOM.searchSuggestions.classList.remove('open');
  DOM.searchSuggestions.innerHTML = '';
}

/* ============================================================
   LOADING STATE
   ============================================================ */
function showListLoading(show) {
  if (DOM.listLoading) DOM.listLoading.style.display = show ? 'flex' : 'none';
  if (show) {
    DOM.hospitalCards.style.display = 'none';
  } else {
    DOM.hospitalCards.style.display = 'flex';
  }
}

/* ============================================================
   SAVE / FAVORITES
   ============================================================ */
function toggleSave(hospital, btn) {
  const idx = State.savedHospitals.findIndex((s) => s.id === hospital.id);
  if (idx === -1) {
    State.savedHospitals.push(hospital);
    btn.classList.add('saved');
    btn.querySelector('svg').setAttribute('fill', 'currentColor');
    showToast(`${hospital.name} saved!`, 'success');
  } else {
    State.savedHospitals.splice(idx, 1);
    btn.classList.remove('saved');
    btn.querySelector('svg').setAttribute('fill', 'none');
    showToast('Removed from saved', 'info');
  }
  localStorage.setItem('lifeline_saved', JSON.stringify(State.savedHospitals));
  renderSavedList();
}

function initSaved() {
  renderSavedList();
}

function renderSavedList() {
  if (!State.savedHospitals.length) {
    DOM.emptySaved.style.display = '';
    // Remove any existing saved cards
    DOM.savedList.querySelectorAll('.saved-card').forEach((c) => c.remove());
    return;
  }
  DOM.emptySaved.style.display = 'none';
  DOM.savedList.querySelectorAll('.saved-card').forEach((c) => c.remove());

  State.savedHospitals.forEach((h) => {
    const card = createSavedCard(h);
    DOM.savedList.appendChild(card);
  });
}

function createSavedCard(h) {
  const card = document.createElement('div');
  card.className = 'saved-card fade-in-up';
  card.innerHTML = `
    <div class="saved-card-header">
      <span class="saved-card-name">${escHtml(h.name)}</span>
      <button class="saved-card-unsave" data-id="${h.id}" aria-label="Remove from saved">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
          <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
        </svg>
      </button>
    </div>
    <p class="saved-card-meta">
      ${h.distance ? `📍 ${h.distance.toFixed(2)} km away` : '📍 Distance unavailable'}
      &nbsp;·&nbsp;
      ${h.emergency === 'open' ? '✓ Emergency Available' : '? Status Unknown'}
    </p>
    <div class="saved-card-actions">
      <a href="https://www.google.com/maps/dir/?api=1&destination=${h.lat},${h.lng}" target="_blank" rel="noopener" class="h-action-btn h-action-nav">
        Navigate
      </a>
      <a href="tel:${h.phone || '112'}" class="h-action-btn h-action-call">
        Call
      </a>
    </div>
  `;
  card.querySelector('.saved-card-unsave').addEventListener('click', () => {
    const idx = State.savedHospitals.findIndex((s) => s.id === h.id);
    if (idx !== -1) State.savedHospitals.splice(idx, 1);
    localStorage.setItem('lifeline_saved', JSON.stringify(State.savedHospitals));
    card.remove();
    if (!State.savedHospitals.length) DOM.emptySaved.style.display = '';
    showToast('Removed from saved', 'info');
    // Update card in list if visible
    const listCard = DOM.hospitalCards.querySelector(`[data-id="${h.id}"] .h-card-save`);
    if (listCard) {
      listCard.classList.remove('saved');
      listCard.querySelector('svg').setAttribute('fill', 'none');
    }
  });
  return card;
}

/* ============================================================
   EMERGENCY MODE
   ============================================================ */
function initEmergency() {
  const triggerEmergency = () => openEmergencyModal();
  DOM.emergencyFab?.addEventListener('click', triggerEmergency);
  DOM.emergencyNavBtn?.addEventListener('click', triggerEmergency);
  DOM.bnavSOS?.addEventListener('click', triggerEmergency);
  DOM.modalClose?.addEventListener('click', closeEmergencyModal);
  DOM.emergencyModal?.addEventListener('click', (e) => {
    if (e.target === DOM.emergencyModal) closeEmergencyModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeEmergencyModal();
  });

  DOM.btnShareLoc?.addEventListener('click', shareLocation);
}

function openEmergencyModal() {
  DOM.emergencyModal.classList.add('open');
  DOM.modalLoading.style.display = 'flex';
  DOM.emergencyHospitals.innerHTML = '';
  document.body.style.overflow = 'hidden';

  if (!State.hospitals.length && State.userLat) {
    // Hospitals not yet loaded — try fetching first
    fetchHospitals(State.userLat, State.userLng).then(() => renderEmergencyModal());
  } else if (State.hospitals.length) {
    setTimeout(renderEmergencyModal, 600);
  } else {
    // No location at all — try geolocation
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        State.userLat = pos.coords.latitude;
        State.userLng = pos.coords.longitude;
        fetchHospitals(State.userLat, State.userLng).then(() => renderEmergencyModal());
      },
      () => {
        DOM.modalLoading.innerHTML = `
          <p style="color:var(--red-vivid);font-size:.9rem">Location unavailable. Grant location access and retry.</p>
        `;
      }
    );
  }
}

function renderEmergencyModal() {
  DOM.modalLoading.style.display = 'none';
  const top3 = State.hospitals.slice(0, 3);
  DOM.emergencyHospitals.innerHTML = '';

  top3.forEach((h, i) => {
    const item = document.createElement('div');
    item.className = 'emergency-hospital-item fade-in-up';
    item.style.animationDelay = `${i * 100}ms`;
    item.innerHTML = `
      <div class="emergency-rank">${i + 1}</div>
      <div class="emergency-h-info">
        <div class="emergency-h-name">${escHtml(h.name)}</div>
        <div class="emergency-h-dist">📍 ${h.distance.toFixed(2)} km away · ${h.emergency === 'open' ? '✓ Emergency Available' : '? Status Unknown'}</div>
        <div class="emergency-h-btns">
          <a href="https://www.google.com/maps/dir/?api=1&destination=${h.lat},${h.lng}"
             target="_blank" rel="noopener" class="h-action-btn h-action-nav">
            Navigate
          </a>
          <a href="tel:${h.phone || '112'}" class="h-action-btn h-action-call">
            ${h.phone ? 'Call' : 'Call 112'}
          </a>
        </div>
      </div>
    `;
    DOM.emergencyHospitals.appendChild(item);
  });

  if (!top3.length) {
    DOM.emergencyHospitals.innerHTML = `
      <p style="text-align:center;color:var(--text-muted);padding:20px">
        No hospitals found nearby. Please call <strong style="color:var(--red-vivid)">112</strong> immediately.
      </p>
    `;
  }
}

function closeEmergencyModal() {
  DOM.emergencyModal.classList.remove('open');
  document.body.style.overflow = '';
}

async function shareLocation() {
  if (!State.userLat) {
    showToast('Location not detected yet', 'warning');
    return;
  }
  const url = `https://www.google.com/maps?q=${State.userLat},${State.userLng}`;
  if (navigator.share) {
    try {
      await navigator.share({
        title: 'LifeLine — My Emergency Location',
        text: `I need help! My location: ${State.userLat.toFixed(5)}, ${State.userLng.toFixed(5)}`,
        url,
      });
    } catch (err) {
      if (err.name !== 'AbortError') showToast('Share failed', 'error');
    }
  } else {
    navigator.clipboard.writeText(url)
      .then(() => showToast('Location link copied!', 'success'))
      .catch(() => showToast('Copy failed', 'error'));
  }
}

/* ============================================================
   AI TRIAGE — Keyword-based
   ============================================================ */
const TRIAGE_RULES = [
  {
    level: 'critical',
    label: '🚨 CRITICAL — Seek Emergency Care Immediately',
    color: 'critical',
    desc: 'Your symptoms indicate a potentially life-threatening condition. Call emergency services (112) RIGHT NOW or go to the nearest emergency room immediately. Do not wait.',
    keywords: [
      'chest pain', 'heart attack', 'stroke', 'unconscious', 'not breathing',
      'stopped breathing', 'no pulse', 'seizure', 'severe bleeding', 'blood loss',
      'anaphylaxis', 'allergic reaction', 'severe', 'difficulty breathing',
      'shortness of breath', 'cant breathe', "can't breathe", 'overdose',
      'poisoning', 'paralysis', 'sudden numbness', 'sudden weakness',
      'loss of consciousness', 'fainting', 'blurred vision', 'head injury',
      'broken bone', 'fracture', 'deep wound', 'deep cut', 'stabbing',
      'drowning', 'electric shock', 'coughing blood', 'vomiting blood',
    ],
  },
  {
    level: 'medium',
    label: '⚠️ MODERATE — Visit a Doctor Soon',
    color: 'medium',
    desc: 'Your symptoms suggest a moderate medical condition that should be evaluated by a doctor within the next few hours. Avoid self-medicating and monitor your condition closely.',
    keywords: [
      'high fever', 'fever above 39', 'persistent fever', 'severe headache',
      'severe pain', 'vomiting', 'diarrhea', 'dehydration', 'dizziness',
      'nausea', 'rash', 'hives', 'swelling', 'infection', 'ear pain',
      'eye pain', 'urinary pain', 'burning urination', 'joint pain',
      'back pain', 'abdominal pain', 'stomach pain', 'appendix',
      'moderate bleeding', 'cut', 'wound', 'sprain', 'injury',
      'breathing difficulty', 'wheezing', 'asthma',
    ],
  },
  {
    level: 'low',
    label: '✅ LOW — Monitor at Home',
    color: 'low',
    desc: 'Your symptoms appear mild and non-life-threatening. Rest, stay hydrated, and monitor your condition. Visit a doctor if symptoms worsen or persist beyond 48–72 hours.',
    keywords: [
      'mild', 'runny nose', 'cold', 'cough', 'sore throat', 'headache',
      'mild fever', 'fatigue', 'tiredness', 'sneezing', 'congestion',
      'minor', 'slight', 'itching', 'dry skin', 'indigestion', 'bloating',
      'gas', 'insomnia', 'stress', 'anxiety mild', 'mild pain',
    ],
  },
];

function initTriage() {
  DOM.btnTriage?.addEventListener('click', runTriage);
  DOM.quickTags?.forEach((tag) => {
    tag.addEventListener('click', () => {
      DOM.symptomsInput.value = tag.dataset.symptom;
      runTriage();
    });
  });
}

function runTriage() {
  const input = DOM.symptomsInput?.value.trim().toLowerCase();
  if (!input) {
    showToast('Please describe your symptoms first', 'warning');
    return;
  }

  let result = null;
  let matchedKeywords = [];

  for (const rule of TRIAGE_RULES) {
    const matched = rule.keywords.filter((kw) => input.includes(kw));
    if (matched.length > 0) {
      result = rule;
      matchedKeywords = matched;
      break; // highest priority matched first
    }
  }

  if (!result) {
    // Default to low if no match
    result = TRIAGE_RULES[2];
    matchedKeywords = ['general symptoms'];
  }

  renderTriageResult(result, matchedKeywords, input);
}

function renderTriageResult(rule, keywords, rawInput) {
  DOM.triageResult.innerHTML = `
    <div class="triage-result-content">
      <div class="triage-level-badge ${rule.color}">
        ${rule.label}
      </div>
      <p class="triage-level-title">${rule.level === 'critical' ? 'Emergency' : rule.level === 'medium' ? 'Moderate' : 'Low Risk'}</p>
      <p class="triage-level-desc">${rule.desc}</p>
      <div class="triage-detected-symptoms">
        <h5>Detected symptoms</h5>
        <div class="triage-symptoms-list">
          ${keywords.map((k) => `<span class="triage-symptom-chip">${escHtml(k)}</span>`).join('')}
        </div>
      </div>
      ${rule.level === 'critical' ? `
        <a href="tel:112" style="display:flex;align-items:center;justify-content:center;gap:8px;margin-top:16px;padding:13px;border-radius:12px;background:var(--red-vivid);color:white;font-weight:700;font-size:.95rem;">
          📞 Call 112 Now
        </a>
      ` : ''}
    </div>
  `;
  DOM.triageResult.classList.remove('fade-in-up');
  void DOM.triageResult.offsetWidth;
  DOM.triageResult.classList.add('fade-in-up');

  if (rule.level === 'critical') {
    showToast('🚨 Critical symptoms detected! Call 112 immediately!', 'error');
  }
}

/* ============================================================
   BOTTOM NAV
   ============================================================ */
function initBottomNav() {
  const bnavItems = $$('.bnav-item');
  bnavItems.forEach((item) => {
    item.addEventListener('click', () => {
      bnavItems.forEach((i) => i.classList.remove('active'));
      item.classList.add('active');
    });
  });
}

/* ============================================================
   TOAST NOTIFICATIONS
   ============================================================ */
function showToast(message, type = 'info') {
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  DOM.toastContainer.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('toast-out');
    setTimeout(() => toast.remove(), 400);
  }, 3200);
}

/* ============================================================
   UTILITY
   ============================================================ */
function escHtml(str) {
  const d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}

/* ============================================================
   BOOT
   ============================================================ */
document.addEventListener('DOMContentLoaded', init);
