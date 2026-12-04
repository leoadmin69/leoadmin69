/* TrajetVIP — demande de devis transport de meubles / montage */
'use strict';

const MAX_ITEMS = 30;

const form = {
  service: 'meubles',
  housing: 'Maison',
  lift: 'Oui',
  assembly: 'Aucun',
  flex: 'Date exacte',
  count: 1,
};

const SERVICE_LABELS = {
  meubles: 'Transport de petits meubles',
  cartons: 'Transport de cartons',
  montage: 'Montage / démontage uniquement',
};

const val = id => $('#' + id).value.trim();

/* ---------- Choix ---------- */
bindChoiceGroup($('#service'), v => {
  form.service = v;
  const onlyAssembly = v === 'montage';
  // Sans transport, une seule adresse suffit
  $('#addr-b-reveal').classList.toggle('open', !onlyAssembly);
  $('#floor-b-field').hidden = onlyAssembly;
  $('#addr-a-label').textContent = onlyAssembly ? 'Adresse d\'intervention' : 'Adresse de départ';
  if (onlyAssembly && form.assembly === 'Aucun') $('#assembly [data-value="Démontage et montage"]').click();
});

bindChoiceGroup($('#housing'), v => {
  form.housing = v;
  $('#floor-reveal').classList.toggle('open', v === 'Appartement' || v === 'Bureau / local');
});

bindChoiceGroup($('#lift'), v => { form.lift = v; });
bindChoiceGroup($('#flex'), v => { form.flex = v; });

bindChoiceGroup($('#assembly'), v => {
  form.assembly = v;
  $('#assembly-reveal').classList.toggle('open', v !== 'Aucun');
});

/* ---------- Objets ---------- */
function renderItems() {
  const box = $('#items');
  while (box.children.length < form.count) {
    const i = box.children.length + 1;
    const row = document.createElement('div');
    row.className = 'item';
    row.innerHTML = `
      <div class="item-title">Objet ${i}</div>
      <input class="input" data-desc type="text" placeholder="Description (ex. commode 3 tiroirs)" aria-label="Description de l'objet ${i}">
      <div class="grid-2" style="gap:8px">
        <div class="unit"><input class="input" data-weight type="number" inputmode="decimal" min="0" placeholder="Poids" aria-label="Poids de l'objet ${i} en kg"><span>kg</span></div>
        <input class="input" data-size type="text" placeholder="Dimensions" aria-label="Dimensions de l'objet ${i}">
      </div>`;
    box.appendChild(row);
  }
  while (box.children.length > form.count) box.lastElementChild.remove();
  $('#count').textContent = form.count;
  $('[data-count="-1"]').disabled = form.count <= 1;
  $('[data-count="1"]').disabled = form.count >= MAX_ITEMS;
}
$$('[data-count]').forEach(btn => btn.addEventListener('click', () => {
  form.count = Math.min(MAX_ITEMS, Math.max(1, form.count + Number(btn.dataset.count)));
  renderItems();
}));
renderItems();

function itemLines() {
  return $$('#items .item').map((row, i) => {
    const desc = $('[data-desc]', row).value.trim();
    const weight = $('[data-weight]', row).value.trim();
    const size = $('[data-size]', row).value.trim();
    if (!desc && !weight && !size) return null;
    return `  • Objet ${i + 1} : ` + [desc, weight && `${weight} kg`, size].filter(Boolean).join(' | ');
  }).filter(Boolean);
}

/* ---------- Date ---------- */
$('#date').min = nowForInput(0);

/* ---------- Validation & envoi ---------- */
['name', 'phone'].forEach(id => $('#' + id).addEventListener('input', e => e.target.classList.remove('invalid')));

$('#quote').addEventListener('submit', e => {
  e.preventDefault();

  const errors = [];
  if (!val('name')) { $('#name').classList.add('invalid'); errors.push('nom'); }
  if (!isValidPhone(val('phone'))) { $('#phone').classList.add('invalid'); errors.push('numéro WhatsApp'); }
  if (!val('addr-a')) { $('#addr-a').classList.add('invalid'); errors.push('adresse'); }
  if (errors.length) {
    toast('À compléter : ' + errors.join(', '));
    $('.invalid')?.focus();
    return;
  }

  const onlyAssembly = form.service === 'montage';
  const withFloors = form.housing === 'Appartement' || form.housing === 'Bureau / local';
  const dateText = formatDateTime($('#date').value) || 'Non précisée';
  const items = itemLines();

  $('#confirm-recap').innerHTML = recapHtml([
    ['Service', SERVICE_LABELS[form.service]],
    [onlyAssembly ? 'Adresse' : 'Départ', val('addr-a')],
    ['Arrivée', onlyAssembly ? '' : val('addr-b')],
    ['Objets', String(form.count)],
    ['Montage', form.assembly],
    ['Date', `${dateText} (${form.flex.toLowerCase()})`],
    ['Client', `${val('name')} · ${val('phone')}`],
  ]);

  const lines = [
    '🛋️ *DEMANDE DE DEVIS — TrajetVIP*',
    '━━━━━━━━━━━━━━━',
    `🔖 *Service :* ${SERVICE_LABELS[form.service]}`,
    `📍 *${onlyAssembly ? 'Adresse' : 'Départ'} :* ${val('addr-a')}`,
    !onlyAssembly && val('addr-b') ? `🏁 *Arrivée :* ${val('addr-b')}` : null,
    `🏠 *Logement :* ${form.housing}`,
    withFloors ? `🔢 *Étage :* départ ${val('floor-a') || '?'}${onlyAssembly ? '' : ` · arrivée ${val('floor-b') || '?'}`}` : null,
    withFloors ? `🛗 *Ascenseur :* ${form.lift}` : null,
    '━━━━━━━━━━━━━━━',
    `📦 *Nombre d'objets :* ${form.count}`,
    items.length ? '📦 *Détail :*\n' + items.join('\n') : null,
    val('details') ? `📝 *Précisions :* ${val('details')}` : null,
    `🔧 *Montage / démontage :* ${form.assembly}`,
    form.assembly !== 'Aucun' && val('assembly-details') ? `📋 *Meubles concernés :* ${val('assembly-details')}` : null,
    '━━━━━━━━━━━━━━━',
    `📅 *Date :* ${dateText} · ${form.flex}`,
    `👤 *Client :* ${val('name')}`,
    `📱 *WhatsApp :* ${val('phone')}`,
    val('notes') ? `💬 *Infos :* ${val('notes')}` : null,
  ].filter(Boolean);

  $('#confirm-send').href = whatsappUrl(lines.join('\n'));
  $('#confirm-modal').showModal();
});

$('#confirm-send').addEventListener('click', () => {
  setTimeout(() => {
    $('#confirm-modal').close();
    toast('Merci ! Envoyez le message dans WhatsApp, nous vous répondons rapidement.');
  }, 400);
});

$$('[data-close]').forEach(btn => btn.addEventListener('click', () => btn.closest('dialog').close()));
$$('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); }));
$$('.input').forEach(i => i.addEventListener('input', () => i.classList.remove('invalid')));
