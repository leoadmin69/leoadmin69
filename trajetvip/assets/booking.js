/* TrajetVIP — réservation de course VTC (page d'accueil) */
'use strict';

const CONFIG = {
  PRICE_PER_KM: 3.3,   // CHF par km
  PRICE_MIN: 20,       // prix minimum en CHF
  MAX_PASSENGERS: 4,
  // Clé Google Maps : à restreindre aux domaines trajetvip.ch dans Google Cloud Console
  GOOGLE_MAPS_API_KEY: 'AIzaSyAKovbLxmPMo5mjh-yZhuN7hC0QbnmNTwk',
  // CallMeBot : envoie la réservation sur le WhatsApp du chauffeur sans que le client quitte le site
  CALLMEBOT_PHONE: '41779127755',
  CALLMEBOT_API_KEY: '7448350',
};

const state = {
  from: null, to: null,          // positions validées par Google
  fromText: '', toText: '',
  km: 0, minutes: 0, price: 0,
  when: 'now',
  payment: 'card',
  pax: { adults: 1, children: 0 },
  mapsReady: false,
  manualMode: false,              // si la carte ne peut pas se charger
};

const el = {
  form: $('#booking'),
  from: $('#from'), to: $('#to'),
  datetime: $('#datetime'),
  whenReveal: $('#when-reveal'),
  step2: $('#step2'),
  price: $('#price'), priceDetail: $('#price-detail'),
  firstname: $('#firstname'), lastname: $('#lastname'), phone: $('#phone'),
  submit: $('#submit'), submitHint: $('#submit-hint'),
  status: $('#status'), mapEmpty: $('#map-empty'),
  statKm: $('#stat-km'), statTime: $('#stat-time'), statPrice: $('#stat-price'),
  paxHint: $('#pax-hint'),
  confirmModal: $('#confirm-modal'), successModal: $('#success-modal'),
};

let map, directionsService, directionsRenderer;

/* ================= Interface ================= */

function setStatus(type, text) {
  el.status.className = 'status ' + (type || '');
  el.status.querySelector('span').textContent = text;
}

function animateNumber(node, to) {
  const from = Number(node.textContent) || 0;
  if (from === to || matchMedia('(prefers-reduced-motion: reduce)').matches) { node.textContent = to; return; }
  const start = performance.now(), dur = 600;
  const tick = now => {
    const p = Math.min(1, (now - start) / dur);
    node.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - p, 3)));
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function formatDuration(min) {
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h}h${String(m).padStart(2, '0')}` : `${m} min`;
}

function computePrice(km) {
  return Math.ceil(Math.max(CONFIG.PRICE_MIN, km * CONFIG.PRICE_PER_KM));
}

function showRoute() {
  el.step2.classList.add('open');
  if (state.manualMode) {
    el.price.parentElement.hidden = true;
    el.priceDetail.textContent = 'Le chauffeur vous confirme le prix sur WhatsApp.';
  } else {
    animateNumber(el.price, state.price);
    el.priceDetail.textContent = `${state.km} km · CHF ${CONFIG.PRICE_PER_KM.toFixed(2)}/km · minimum CHF ${CONFIG.PRICE_MIN}`;
    el.statKm.textContent = state.km;
    el.statTime.textContent = formatDuration(state.minutes);
    el.statPrice.textContent = state.price;
  }
  updateSubmit();
}

function clearRoute() {
  state.km = state.minutes = state.price = 0;
  el.statKm.textContent = el.statTime.textContent = el.statPrice.textContent = '—';
  if (directionsRenderer) directionsRenderer.set('directions', null);
  el.mapEmpty.classList.remove('hidden');
  setStatus('', 'En attente');
  updateSubmit();
}

function missingFields() {
  const missing = [];
  const routeOk = state.manualMode
    ? el.from.value.trim().length >= 3 && el.to.value.trim().length >= 3
    : state.price > 0;
  if (!routeOk) missing.push('trajet');
  if (state.when === 'later' && (!el.datetime.value || new Date(el.datetime.value) < new Date())) missing.push('date à venir');
  if (!el.firstname.value.trim()) missing.push('prénom');
  if (!el.lastname.value.trim()) missing.push('nom');
  if (!isValidPhone(el.phone.value)) missing.push('WhatsApp');
  return missing;
}

function updateSubmit() {
  const missing = missingFields();
  el.submit.disabled = missing.length > 0;
  if (!missing.length) {
    el.submitHint.textContent = 'Aucun paiement maintenant : vous réglez la course au chauffeur.';
  } else if (missing.includes('trajet')) {
    el.submitHint.textContent = state.manualMode
      ? 'Saisissez une adresse de départ et une destination.'
      : 'Choisissez une adresse de départ et une destination dans la liste.';
  } else {
    el.submitHint.textContent = 'À compléter : ' + missing.join(', ') + '.';
  }
}

/* ================= Google Maps ================= */

function mapStyles() {
  if (!Theme.isDark()) {
    return [
      { featureType: 'poi', stylers: [{ visibility: 'off' }] },
      { featureType: 'transit', stylers: [{ visibility: 'off' }] },
      { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#F5E7B8' }] },
      { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#C7DCEB' }] },
    ];
  }
  return [
    { elementType: 'geometry', stylers: [{ color: '#161618' }] },
    { elementType: 'labels.text.stroke', stylers: [{ color: '#161618' }] },
    { elementType: 'labels.text.fill', stylers: [{ color: '#8A8A90' }] },
    { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#26262A' }] },
    { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#3A3220' }] },
    { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0B1118' }] },
    { featureType: 'poi', stylers: [{ visibility: 'off' }] },
    { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  ];
}

// Appelée par le script Google Maps une fois chargé
window.initMap = function initMap() {
  try {
    map = new google.maps.Map($('#map'), {
      center: { lat: 46.8182, lng: 8.2275 },
      zoom: 7,
      styles: mapStyles(),
      disableDefaultUI: true,
      zoomControl: true,
      gestureHandling: 'cooperative',
    });
    Theme.onChange(() => map.setOptions({ styles: mapStyles() }));

    directionsService = new google.maps.DirectionsService();
    directionsRenderer = new google.maps.DirectionsRenderer({
      map,
      polylineOptions: { strokeColor: '#C9A227', strokeWeight: 5, strokeOpacity: 0.95 },
    });

    const options = {
      componentRestrictions: { country: 'ch' },
      fields: ['formatted_address', 'geometry', 'name'],
    };
    setupAutocomplete(el.from, 'from', options);
    setupAutocomplete(el.to, 'to', options);

    state.mapsReady = true;
  } catch (e) {
    console.error('[TrajetVIP] Carte indisponible', e);
    enableManualMode();
  }
};

// Google appelle cette fonction si la clé est refusée (domaine non autorisé, quota…)
window.gm_authFailure = () => enableManualMode();

function setupAutocomplete(input, key, options) {
  const ac = new google.maps.places.Autocomplete(input, options);
  ac.addListener('place_changed', () => {
    const place = ac.getPlace();
    if (!place || !place.geometry) {
      toast('Choisissez une adresse proposée dans la liste.');
      return;
    }
    state[key] = place.geometry.location;
    state[key + 'Text'] = place.name && place.formatted_address && !place.formatted_address.startsWith(place.name)
      ? `${place.name}, ${place.formatted_address}`
      : (place.formatted_address || place.name);
    input.classList.remove('invalid');
    calculateRoute();
  });
}

function calculateRoute() {
  if (!state.from || !state.to || !directionsService) return;
  setStatus('loading', 'Calcul…');
  directionsService.route({
    origin: state.from,
    destination: state.to,
    travelMode: google.maps.TravelMode.DRIVING,
    region: 'ch',
  }, (result, status) => {
    if (status !== 'OK') {
      setStatus('err', 'Trajet introuvable');
      toast('Impossible de calculer ce trajet. Vérifiez les adresses.');
      clearRoute();
      return;
    }
    directionsRenderer.setDirections(result);
    const leg = result.routes[0].legs[0];
    state.km = Math.round(leg.distance.value / 100) / 10;
    state.minutes = Math.round(leg.duration.value / 60);
    state.price = computePrice(state.km);
    el.mapEmpty.classList.add('hidden');
    setStatus('ok', 'Trajet calculé');
    showRoute();
  });
}

function enableManualMode() {
  if (state.manualMode) return;
  state.manualMode = true;
  setStatus('err', 'Carte indisponible');
  $('#map').hidden = true;
  el.mapEmpty.classList.remove('hidden');
  el.mapEmpty.querySelector('span').innerHTML = 'Carte momentanément indisponible.<br>Saisissez vos adresses, le chauffeur vous confirmera le prix.';
  $$('.pac-container').forEach(n => n.remove());
  // Google désactive les champs quand la clé est refusée : on les remplace par des copies propres
  ['from', 'to'].forEach(key => {
    const old = el[key];
    const fresh = old.cloneNode(false);
    fresh.disabled = false;
    fresh.className = 'input';
    fresh.placeholder = 'Adresse, gare, aéroport…';
    fresh.value = old.value;
    fresh.removeAttribute('style');
    fresh.addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); });
    old.replaceWith(fresh);
    el[key] = fresh;
  });
  const onType = () => {
    if (el.from.value.trim().length >= 3 && el.to.value.trim().length >= 3) showRoute();
    updateSubmit();
  };
  el.from.addEventListener('input', onType);
  el.to.addEventListener('input', onType);
  onType();
}

function loadGoogleMaps() {
  const s = document.createElement('script');
  s.src = `https://maps.googleapis.com/maps/api/js?key=${CONFIG.GOOGLE_MAPS_API_KEY}&libraries=places&language=fr&region=CH&callback=initMap&loading=async`;
  s.async = true;
  s.onerror = enableManualMode;
  document.head.appendChild(s);
  // Si rien n'a chargé après 10 s (réseau lent, bloqueur…), on passe en saisie libre
  setTimeout(() => { if (!state.mapsReady) enableManualMode(); }, 10000);
}

/* ================= Champs ================= */

// Si l'utilisateur modifie l'adresse à la main, l'ancienne position n'est plus valable
[['from', el.from], ['to', el.to]].forEach(([key, input]) => {
  input.addEventListener('input', () => {
    if (state.manualMode) return;
    if (state[key]) { state[key] = null; state[key + 'Text'] = ''; clearRoute(); }
  });
  input.addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); });
});

bindChoiceGroup($('#when'), value => {
  state.when = value;
  el.whenReveal.classList.toggle('open', value === 'later');
  if (value === 'later') {
    el.datetime.min = nowForInput(30);
    if (!el.datetime.value) el.datetime.value = nowForInput(60);
  }
  updateSubmit();
});
el.datetime.addEventListener('input', updateSubmit);

bindChoiceGroup($('#payment'), value => { state.payment = value; });
$$('#payment button').forEach(b => { b.type = 'button'; });

[el.firstname, el.lastname, el.phone].forEach(input => input.addEventListener('input', () => {
  input.classList.remove('invalid');
  updateSubmit();
}));
el.phone.addEventListener('blur', () => {
  el.phone.classList.toggle('invalid', el.phone.value.trim() !== '' && !isValidPhone(el.phone.value));
});

/* Passagers : 4 maximum au total, au moins 1 adulte */
function renderPax() {
  const total = state.pax.adults + state.pax.children;
  $('#adults').textContent = state.pax.adults;
  $('#children').textContent = state.pax.children;
  $$('[data-step]').forEach(btn => {
    const type = btn.dataset.step, delta = Number(btn.dataset.delta);
    const min = type === 'adults' ? 1 : 0;
    btn.disabled = delta < 0 ? state.pax[type] <= min : total >= CONFIG.MAX_PASSENGERS;
  });
  el.paxHint.hidden = total < CONFIG.MAX_PASSENGERS;
}
$$('[data-step]').forEach(btn => btn.addEventListener('click', () => {
  state.pax[btn.dataset.step] += Number(btn.dataset.delta);
  renderPax();
}));
renderPax();

/* Liens WhatsApp « devis » */
$$('[data-wa-quote]').forEach(a => {
  a.href = whatsappUrl('Bonjour, je souhaite obtenir un devis pour une course VTC.');
  a.target = '_blank';
  a.rel = 'noopener';
});

/* ================= Réservation ================= */

const PAYMENT_LABELS = { twint: 'Twint', card: 'Carte bancaire', cash: 'Espèces à bord' };

function booking() {
  const fromText = state.manualMode ? el.from.value.trim() : state.fromText;
  const toText = state.manualMode ? el.to.value.trim() : state.toText;
  const whenText = state.when === 'now' ? 'Dès que possible' : formatDateTime(el.datetime.value);
  const pax = `${state.pax.adults} adulte${state.pax.adults > 1 ? 's' : ''}` +
    (state.pax.children ? `, ${state.pax.children} enfant${state.pax.children > 1 ? 's' : ''}` : '');
  return {
    fromText, toText, whenText, pax,
    name: `${el.firstname.value.trim()} ${el.lastname.value.trim()}`,
    phone: el.phone.value.trim(),
    payment: PAYMENT_LABELS[state.payment],
    priceText: state.manualMode ? 'À confirmer' : `CHF ${state.price}`,
  };
}

function bookingMessage(b) {
  return [
    '🚘 *NOUVELLE RÉSERVATION — TrajetVIP*',
    '━━━━━━━━━━━━━━━',
    `📍 *Départ :* ${b.fromText}`,
    `🏁 *Arrivée :* ${b.toText}`,
    `🕐 *Heure :* ${b.whenText}`,
    state.manualMode ? null : `📏 *Distance :* ${state.km} km (≈ ${formatDuration(state.minutes)})`,
    `💰 *Prix :* ${b.priceText}`,
    `💳 *Paiement :* ${b.payment}`,
    `👥 *Passagers :* ${b.pax}`,
    '━━━━━━━━━━━━━━━',
    `👤 *Client :* ${b.name}`,
    `📱 *WhatsApp client :* ${b.phone}`,
  ].filter(Boolean).join('\n');
}

el.form.addEventListener('submit', e => {
  e.preventDefault();
  const missing = missingFields();
  if (missing.length) { toast('À compléter : ' + missing.join(', ')); return; }

  const b = booking();
  $('#confirm-notice').innerHTML = state.payment === 'twint'
    ? '<div class="notice">📲 Le chauffeur vous enverra les informations de paiement Twint sur WhatsApp après confirmation.</div>'
    : '';
  $('#confirm-recap').innerHTML = recapHtml([
    ['Départ', b.fromText],
    ['Arrivée', b.toText],
    ['Heure', b.whenText],
    state.manualMode ? ['Distance', ''] : ['Distance', `${state.km} km · ${formatDuration(state.minutes)}`],
    ['Passagers', b.pax],
    ['Paiement', b.payment],
    ['Client', `${b.name} · ${b.phone}`],
    ['Prix estimé', b.priceText, 'gold'],
  ]);
  el.confirmModal.showModal();
});

$('#confirm-send').addEventListener('click', async () => {
  const btn = $('#confirm-send');
  const b = booking();
  const message = bookingMessage(b);
  btn.disabled = true;
  btn.innerHTML = '<span class="spin"></span> Envoi…';

  try {
    const url = `https://api.callmebot.com/whatsapp.php?phone=${CONFIG.CALLMEBOT_PHONE}` +
      `&text=${encodeURIComponent(message)}&apikey=${CONFIG.CALLMEBOT_API_KEY}`;
    // "no-cors" : la réponse n'est pas lisible, on vérifie seulement que la requête est partie
    await fetch(url, { mode: 'no-cors' });
  } catch (err) {
    console.warn('[TrajetVIP] Envoi automatique impossible', err);
  }

  btn.disabled = false;
  btn.textContent = 'Confirmer et envoyer';
  el.confirmModal.close();

  $('#success-recap').innerHTML = recapHtml([
    ['Statut', 'En attente du chauffeur'],
    ['Trajet', `${b.fromText} → ${b.toText}`],
    ['Réponse sur', b.phone],
    ['Prix estimé', b.priceText, 'gold'],
  ]);
  $('#success-wa').href = whatsappUrl(message);
  el.successModal.showModal();
});

$$('[data-close]').forEach(btn => btn.addEventListener('click', () => btn.closest('dialog').close()));
$$('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); }));

$('#new-booking').addEventListener('click', () => {
  el.successModal.close();
  el.form.reset();
  state.from = state.to = null;
  state.fromText = state.toText = '';
  state.pax = { adults: 1, children: 0 };
  renderPax();
  $('#when [data-value="now"]').click();
  $('#payment [data-value="card"]').click();
  el.step2.classList.remove('open');
  clearRoute();
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

updateSubmit();
loadGoogleMaps();
