const $ = id => document.getElementById(id);
let token = '';
let search = null;
let labels = {};
let manual = [];
let revealed = false;
let searchInput = null;

fetch('/api/config').then(r => r.json()).then(data => { token = data.token; }).catch(() => showError('Could not load the local evaluation token. Reload the page.'));
function showError(message) { $('vendor-error').textContent = message; $('vendor-error').hidden = false; }
function clearError() { $('vendor-error').hidden = true; }
function element(tag, className, content) { const node = document.createElement(tag); if (className) node.className = className; if (content != null) node.textContent = content; return node; }
function providerName(provider) { return provider.name || 'Unnamed business'; }
function updateProgress() {
  const count = search.candidates.length;
  const labeled = search.candidates.filter(p => labels[p.placeId]).length;
  const required = Math.min(5, count);
  $('vendor-progress').textContent = `${labeled}/${count} labeled · ${manual.length}/${required} selected`;
  $('vendor-finish').disabled = labeled !== count || manual.length !== required;
}
function renderCandidates() {
  const box = $('vendor-candidates'); box.replaceChildren();
  search.candidates.forEach((provider, index) => {
    const card = element('article', 'vendor-card');
    const top = element('div', 'vendor-card-top');
    top.append(element('strong', '', `${index + 1}. ${providerName(provider)}`));
    top.append(element('span', 'pill', provider.distanceMeters == null ? 'Distance unknown' : `${(provider.distanceMeters / 1000).toFixed(1)} km`));
    card.append(top);
    card.append(element('p', '', provider.address || provider.area || 'No address from Google'));
    card.append(element('p', '', `Google type: ${provider.primaryType || 'unknown'} · Other types: ${(provider.types || []).join(', ') || 'none'} · Rating: ${provider.rating ?? 'none'} (${provider.ratingCount ?? 0} reviews) · Phone: ${provider.phoneNumber ? 'yes' : 'no'} · Status: ${provider.businessStatus || 'unknown'}`));
    const controls = element('div', 'vendor-controls');
    const label = element('label', 'field', 'Your relevance label');
    const select = document.createElement('select');
    [['', 'Choose label'], ['relevant', 'Relevant'], ['irrelevant', 'Wrong service'], ['unclear', 'Unclear']].forEach(([value, text]) => { const option = document.createElement('option'); option.value = value; option.textContent = text; select.append(option); });
    select.value = labels[provider.placeId] || ''; select.disabled = revealed;
    select.addEventListener('change', () => { if (select.value) labels[provider.placeId] = select.value; else delete labels[provider.placeId]; updateProgress(); });
    label.append(select); controls.append(label);
    const pick = element('button', 'secondary', manual.includes(provider.placeId) ? 'Remove from your five' : 'Choose for your five');
    pick.type = 'button'; pick.disabled = revealed || (!manual.includes(provider.placeId) && manual.length >= 5);
    pick.addEventListener('click', () => { manual = manual.includes(provider.placeId) ? manual.filter(id => id !== provider.placeId) : [...manual, provider.placeId]; renderCandidates(); });
    controls.append(pick);
    if (manual.includes(provider.placeId)) controls.append(element('span', 'vendor-picked', `Your #${manual.indexOf(provider.placeId) + 1}`));
    card.append(controls); box.append(card);
  });
  updateProgress();
}
function fraction(n, d) { return d ? `${n}/${d} · ${(100 * n / d).toFixed(0)}%` : '—'; }
function score(title, value, explanation) { const node = element('div', 'score'); node.append(element('span', '', title), element('strong', '', value), element('span', 'hint', explanation)); return node; }
function listItem(provider, label) { const li = element('li', '', providerName(provider)); li.append(element('small', '', `${provider.area || provider.address || 'Area unknown'} · ${label || 'Unlabeled'}`)); return li; }
function showComparison() {
  revealed = true;
  const byId = new Map(search.candidates.map(p => [p.placeId, p]));
  const product = search.selected;
  const relevantRaw = search.candidates.filter(p => labels[p.placeId] === 'relevant').length;
  const relevantProduct = product.filter(p => labels[p.placeId] === 'relevant').length;
  const unclearProduct = product.filter(p => labels[p.placeId] === 'unclear').length;
  const overlap = product.filter(p => manual.includes(p.placeId)).length;
  $('vendor-scores').replaceChildren(
    score('Google relevance', fraction(relevantRaw, search.candidates.length), 'Relevant labels among all returned businesses'),
    score('Product shortlist relevance', fraction(relevantProduct, product.length), 'Relevant labels among the product picks'),
    score('Agreement with your five', fraction(overlap, manual.length), 'Product picks also in your own five'),
    score('Product coverage', fraction(product.length, Math.min(5, search.candidates.length)), `${unclearProduct} product picks labeled unclear · ${search.shortfall} short of target`));
  $('vendor-manual').replaceChildren(...manual.map(id => listItem(byId.get(id), labels[id])));
  $('vendor-product').replaceChildren(...product.map(p => listItem(p, labels[p.placeId])));
  $('vendor-results').hidden = false;
  $('vendor-finish').disabled = true;
  $('vendor-results').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
$('vendor-service').addEventListener('change', () => { $('vendor-custom-wrap').hidden = $('vendor-service').value !== 'other'; });
$('vendor-form').addEventListener('submit', async event => {
  event.preventDefault(); clearError();
  const latitude = Number($('vendor-lat').value), longitude = Number($('vendor-lon').value);
  if (!$('vendor-lat').value || !$('vendor-lon').value || !Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180 || !$('vendor-consent').checked) { showError('Enter a valid pin and confirm API usage.'); return; }
  if ($('vendor-service').value === 'other' && $('vendor-custom').value.trim().length < 2) { showError('Enter a service name with at least two characters.'); return; }
  if (!token) { showError('The local evaluation token is unavailable. Reload the page.'); return; }
  searchInput = { serviceType: $('vendor-service').value, latitude, longitude, confirmApiUsage: true };
  if (searchInput.serviceType === 'other') searchInput.customService = $('vendor-custom').value.trim();
  $('vendor-search').disabled = true; $('vendor-status').textContent = 'Searching Google through the product flow…';
  $('vendor-review').hidden = true; $('vendor-results').hidden = true;
  try {
    const response = await fetch('/api/vendors/search', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Evaluation-Token': token }, body: JSON.stringify(searchInput) });
    const data = await response.json(); if (!response.ok) throw Error(data.error || `HTTP ${response.status}`);
    search = data; labels = {}; manual = []; revealed = false;
    $('vendor-count').textContent = `${data.fetched} returned · ${data.selected.length} product picks hidden`;
    $('vendor-review').hidden = false; $('vendor-status').textContent = `${data.fetched} results received. Label them before comparison.`;
    if (!data.candidates.length) { $('vendor-progress').textContent = 'No businesses returned. Try another pin or service.'; $('vendor-finish').disabled = false; }
    else renderCandidates();
  } catch (error) { showError(error.message); $('vendor-status').textContent = 'Search failed'; }
  finally { $('vendor-search').disabled = false; }
});
$('vendor-finish').addEventListener('click', showComparison);
$('vendor-download').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify({ createdAt: new Date().toISOString(), input: searchInput, candidates: search.candidates, labels, manualTopFivePlaceIds: manual, productTopFivePlaceIds: search.selected.map(p => p.placeId), productSummary: { fetched: search.fetched, strictPassCount: search.strictPassCount, ratingCutoff: search.ratingCutoff, eligibleCount: search.eligibleCount, shortfall: search.shortfall } }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = `vendor-evaluation-${Date.now()}.json`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
});
