/* ============================================================
   CHER'S CLOSET — Digital Wardrobe App
   Features: clothing management, outfit builder, Google Photos
   Storage: IndexedDB (images + data)
   ============================================================ */

// ===== STATE ==========================================================
const state = {
  clothing:            [],
  outfits:             [],
  currentFilter:       'all',
  currentOutfit:       {},      // { category: itemId }
  currentSlot:         null,
  editingItemId:       null,
  viewingOutfitId:     null,
  googleAccessToken:   null,
  selectedGooglePhotos: [],
  pendingImageData:    null,
  settings: {
    googleClientId: ''
  }
};

// ===== INDEXEDDB ======================================================
let db = null;

function initDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('CherClosetDB', 1);
    req.onupgradeneeded = (e) => {
      const d = e.target.result;
      if (!d.objectStoreNames.contains('clothing')) d.createObjectStore('clothing', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('outfits'))  d.createObjectStore('outfits',  { keyPath: 'id' });
    };
    req.onsuccess = (e) => { db = e.target.result; resolve(); };
    req.onerror   = (e) => reject(e.target.error);
  });
}

const dbGetAll = (store) => new Promise((res, rej) => {
  const r = db.transaction(store, 'readonly').objectStore(store).getAll();
  r.onsuccess = () => res(r.result);
  r.onerror   = () => rej(r.error);
});

const dbPut = (store, item) => new Promise((res, rej) => {
  const r = db.transaction(store, 'readwrite').objectStore(store).put(item);
  r.onsuccess = () => res();
  r.onerror   = () => rej(r.error);
});

const dbDelete = (store, id) => new Promise((res, rej) => {
  const r = db.transaction(store, 'readwrite').objectStore(store).delete(id);
  r.onsuccess = () => res();
  r.onerror   = () => rej(r.error);
});

const dbClear = (store) => new Promise((res, rej) => {
  const r = db.transaction(store, 'readwrite').objectStore(store).clear();
  r.onsuccess = () => res();
  r.onerror   = () => rej(r.error);
});

// ===== INIT ===========================================================
async function init() {
  try {
    await initDB();
    state.clothing = await dbGetAll('clothing');
    state.outfits  = await dbGetAll('outfits');

    const saved = localStorage.getItem('cher-closet-settings');
    if (saved) state.settings = { ...state.settings, ...JSON.parse(saved) };

    setupDropZone();
    renderCloset();
    renderOutfits();
    renderOutfitBuilder();
  } catch (err) {
    console.error('Init error:', err);
    showToast('Error loading app. Please refresh.');
  }
}

// ===== NAVIGATION =====================================================
function showView(view) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  document.getElementById(`view-${view}`).classList.add('active');
  document.getElementById(`nav-${view}`).classList.add('active');
  if (view === 'closet')  renderCloset();
  if (view === 'outfits') renderOutfits();
}

// ===== CLOSET RENDERING ===============================================
function renderCloset() {
  const grid  = document.getElementById('clothing-grid');
  const empty = document.getElementById('closet-empty');

  let items = state.clothing;
  if (state.currentFilter !== 'all') {
    items = items.filter(i => i.category === state.currentFilter);
  }

  if (items.length === 0) {
    grid.style.display = 'none';
    empty.classList.add('visible');
  } else {
    grid.style.display = 'grid';
    empty.classList.remove('visible');
    grid.innerHTML = items.map(item => `
      <div class="clothing-item" onclick="openEditItem('${item.id}')">
        <img class="clothing-item-image" src="${escapeAttr(item.imageData)}" alt="${escapeAttr(item.name)}" loading="lazy">
        <div class="clothing-item-info">
          <div class="clothing-item-name">${escapeHtml(item.name)}</div>
          <div class="clothing-item-meta">${escapeHtml(item.category)}${item.color ? ' · ' + escapeHtml(item.color) : ''}</div>
        </div>
        <button class="item-action-btn" onclick="quickDelete(event,'${item.id}')" title="Remove item">✕</button>
      </div>
    `).join('');
  }
}

function filterCategory(category, btn) {
  state.currentFilter = category;
  document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  renderCloset();
}

// ===== ADD ITEM =======================================================
function openAddItem() {
  state.pendingImageData = null;
  document.getElementById('preview-image').src = '';
  document.getElementById('item-preview').classList.remove('visible');
  document.getElementById('item-form').style.display = 'none';
  document.getElementById('item-name').value    = '';
  document.getElementById('item-color').value   = '';
  document.getElementById('item-category').value = 'tops';
  document.getElementById('save-item-btn').disabled = true;
  openModal('modal-add-item');
}

function setupDropZone() {
  const zone = document.getElementById('drop-zone');
  if (!zone) return;

  zone.addEventListener('dragover', e => {
    e.preventDefault();
    zone.classList.add('drag-over');
  });
  zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
  zone.addEventListener('drop', e => {
    e.preventDefault();
    zone.classList.remove('drag-over');
    const file = e.dataTransfer.files[0];
    if (file && file.type.startsWith('image/')) processImageFile(file);
  });
}

function handleFileUpload(e) {
  const file = e.target.files[0];
  if (file) processImageFile(file);
  e.target.value = '';
}

function processImageFile(file) {
  const reader = new FileReader();
  reader.onload = (e) => {
    state.pendingImageData = e.target.result;
    showImagePreview(state.pendingImageData);

    // Auto-fill name from filename
    const nameInput = document.getElementById('item-name');
    if (!nameInput.value) {
      const raw = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ');
      nameInput.value = raw.replace(/\b\w/g, l => l.toUpperCase());
    }
    document.getElementById('save-item-btn').disabled = false;
  };
  reader.readAsDataURL(file);
}

function showImagePreview(dataUrl) {
  const preview = document.getElementById('item-preview');
  document.getElementById('preview-image').src = dataUrl;
  preview.classList.add('visible');
  document.getElementById('item-form').style.display = 'block';
}

async function saveItem() {
  if (!state.pendingImageData) { showToast('Please select an image first'); return; }

  const name     = document.getElementById('item-name').value.trim() || 'Unnamed Item';
  const category = document.getElementById('item-category').value;
  const color    = document.getElementById('item-color').value.trim();

  const item = {
    id:        genId(),
    name,
    category,
    color,
    imageData: state.pendingImageData,
    dateAdded: new Date().toISOString()
  };

  try {
    await dbPut('clothing', item);
    state.clothing.unshift(item);
    state.pendingImageData = null;
    closeModal('modal-add-item');
    renderCloset();
    showToast(`"${name}" added to your closet! ✨`);
  } catch (err) {
    console.error(err);
    showToast('Error saving item. Image may be too large.');
  }
}

// ===== EDIT / DELETE ITEM =============================================
function openEditItem(id) {
  const item = state.clothing.find(i => i.id === id);
  if (!item) return;
  state.editingItemId = id;

  document.getElementById('edit-preview-image').src  = item.imageData;
  document.getElementById('edit-item-name').value     = item.name;
  document.getElementById('edit-item-category').value = item.category;
  document.getElementById('edit-item-color').value    = item.color || '';
  openModal('modal-edit-item');
}

async function saveEditItem() {
  const item = state.clothing.find(i => i.id === state.editingItemId);
  if (!item) return;

  item.name     = document.getElementById('edit-item-name').value.trim() || item.name;
  item.category = document.getElementById('edit-item-category').value;
  item.color    = document.getElementById('edit-item-color').value.trim();

  await dbPut('clothing', item);
  closeModal('modal-edit-item');
  renderCloset();
  showToast('Item updated!');
}

async function deleteEditingItem() {
  if (!confirm('Remove this item from your closet?')) return;
  await removeItem(state.editingItemId);
  closeModal('modal-edit-item');
}

async function quickDelete(e, id) {
  e.stopPropagation();
  if (!confirm('Remove this item from your closet?')) return;
  await removeItem(id);
}

async function removeItem(id) {
  await dbDelete('clothing', id);
  state.clothing = state.clothing.filter(i => i.id !== id);

  // Remove from saved outfits
  for (const outfit of state.outfits) {
    let changed = false;
    for (const [cat, itemId] of Object.entries(outfit.items)) {
      if (itemId === id) { delete outfit.items[cat]; changed = true; }
    }
    if (changed) await dbPut('outfits', outfit);
  }

  // Remove from current builder
  for (const [cat, itemId] of Object.entries(state.currentOutfit)) {
    if (itemId === id) delete state.currentOutfit[cat];
  }

  renderCloset();
  renderOutfitBuilder();
  showToast('Item removed from closet');
}

// ===== OUTFIT BUILDER =================================================
const SLOT_CONFIG = {
  outerwear:   { icon: '🧥', label: 'Outerwear' },
  tops:        { icon: '👚', label: 'Top'        },
  dresses:     { icon: '👗', label: 'Dress'      },
  bottoms:     { icon: '👖', label: 'Bottom'     },
  shoes:       { icon: '👠', label: 'Shoes'      },
  accessories: { icon: '💍', label: 'Accessories'},
  bags:        { icon: '👜', label: 'Bag'        }
};

function renderOutfitBuilder() {
  Object.keys(SLOT_CONFIG).forEach(category => {
    const slot   = document.getElementById(`slot-${category}`);
    if (!slot) return;
    const itemId = state.currentOutfit[category];

    if (itemId) {
      const item = state.clothing.find(i => i.id === itemId);
      if (item) {
        slot.classList.add('filled');
        slot.innerHTML = `
          <img src="${escapeAttr(item.imageData)}" alt="${escapeAttr(item.name)}">
          <button class="slot-remove-btn" onclick="event.stopPropagation(); clearSlot('${category}')" title="Remove">✕</button>
        `;
        return;
      }
    }

    slot.classList.remove('filled');
    const cfg = SLOT_CONFIG[category];
    slot.innerHTML = `
      <div class="slot-placeholder">
        <span class="slot-icon">${cfg.icon}</span>
        <span>${cfg.label}</span>
      </div>
    `;
  });
}

function selectForSlot(category) {
  state.currentSlot = category;
  const cfg   = SLOT_CONFIG[category];
  const items = state.clothing.filter(i => i.category === category);

  document.getElementById('picker-title').textContent = `Select ${cfg.label}`;

  const grid  = document.getElementById('picker-grid');
  const empty = document.getElementById('picker-empty');
  const removeAction = document.getElementById('picker-remove-action');

  // Show remove button only if slot is filled
  removeAction.style.display = state.currentOutfit[category] ? 'block' : 'none';

  if (items.length === 0) {
    grid.style.display = 'none';
    empty.classList.add('visible');
  } else {
    grid.style.display = 'grid';
    empty.classList.remove('visible');
    const currentId = state.currentOutfit[category];
    grid.innerHTML = items.map(item => `
      <div class="picker-item ${item.id === currentId ? 'selected' : ''}" onclick="pickItem('${item.id}')">
        <img src="${escapeAttr(item.imageData)}" alt="${escapeAttr(item.name)}" loading="lazy">
        <div class="picker-item-name">${escapeHtml(item.name)}</div>
      </div>
    `).join('');
  }

  openModal('modal-picker');
}

function pickItem(itemId) {
  state.currentOutfit[state.currentSlot] = itemId;
  closeModal('modal-picker');
  renderOutfitBuilder();
}

function removeFromSlot() {
  if (state.currentSlot) {
    delete state.currentOutfit[state.currentSlot];
    closeModal('modal-picker');
    renderOutfitBuilder();
  }
}

function clearSlot(category) {
  delete state.currentOutfit[category];
  renderOutfitBuilder();
}

function clearOutfit() {
  state.currentOutfit = {};
  renderOutfitBuilder();
}

function saveCurrentOutfit() {
  if (Object.keys(state.currentOutfit).length === 0) {
    showToast('Add some items to your outfit first!');
    return;
  }
  // Build save preview
  const previewEl = document.getElementById('outfit-save-preview');
  const previewItems = Object.entries(state.currentOutfit)
    .map(([, id]) => state.clothing.find(c => c.id === id))
    .filter(Boolean);

  previewEl.innerHTML = previewItems.map(item => `
    <div class="outfit-save-preview-item">
      <img src="${escapeAttr(item.imageData)}" alt="${escapeAttr(item.name)}">
    </div>
  `).join('');

  document.getElementById('outfit-name').value  = '';
  document.getElementById('outfit-notes').value = '';
  openModal('modal-save-outfit');
}

async function confirmSaveOutfit() {
  const name  = document.getElementById('outfit-name').value.trim() || `Outfit ${state.outfits.length + 1}`;
  const notes = document.getElementById('outfit-notes').value.trim();

  const outfit = {
    id:          genId(),
    name,
    notes,
    items:       { ...state.currentOutfit },
    dateCreated: new Date().toISOString()
  };

  await dbPut('outfits', outfit);
  state.outfits.unshift(outfit);
  state.currentOutfit = {};

  closeModal('modal-save-outfit');
  renderOutfitBuilder();
  showToast(`"${name}" saved to your outfits! 💅`);
}

// ===== OUTFITS VIEW ===================================================
function renderOutfits() {
  const grid  = document.getElementById('outfits-grid');
  const empty = document.getElementById('outfits-empty');

  if (state.outfits.length === 0) {
    grid.style.display = 'none';
    empty.classList.add('visible');
    return;
  }

  grid.style.display = 'grid';
  empty.classList.remove('visible');

  grid.innerHTML = state.outfits.map(outfit => {
    const itemIds = Object.values(outfit.items).slice(0, 4);
    const items   = itemIds.map(id => state.clothing.find(c => c.id === id)).filter(Boolean);

    const cells = [0, 1, 2, 3].map(i => {
      if (items[i]) {
        return `<div class="outfit-preview-cell"><img src="${escapeAttr(items[i].imageData)}" alt=""></div>`;
      }
      return `<div class="outfit-preview-cell outfit-preview-placeholder">✨</div>`;
    }).join('');

    const date  = new Date(outfit.dateCreated).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const count = Object.keys(outfit.items).length;

    return `
      <div class="outfit-card" onclick="viewOutfit('${outfit.id}')">
        <div class="outfit-card-preview">${cells}</div>
        <div class="outfit-card-info">
          <div class="outfit-card-name">${escapeHtml(outfit.name)}</div>
          <div class="outfit-card-count">${count} item${count !== 1 ? 's' : ''}</div>
          <div class="outfit-card-date">${date}</div>
        </div>
      </div>
    `;
  }).join('');
}

function viewOutfit(outfitId) {
  state.viewingOutfitId = outfitId;
  const outfit = state.outfits.find(o => o.id === outfitId);
  if (!outfit) return;

  document.getElementById('view-outfit-title').textContent = outfit.name;

  const items = Object.entries(outfit.items)
    .map(([cat, id]) => ({ item: state.clothing.find(c => c.id === id), category: cat }))
    .filter(({ item }) => Boolean(item));

  document.getElementById('outfit-detail-grid').innerHTML = items.map(({ item, category }) => `
    <div class="outfit-detail-item">
      <img src="${escapeAttr(item.imageData)}" alt="${escapeAttr(item.name)}">
      <div class="outfit-detail-item-name">${escapeHtml(item.name)}</div>
      <div class="outfit-detail-item-cat">${escapeHtml(category)}</div>
    </div>
  `).join('');

  const notesEl = document.getElementById('outfit-notes-display');
  if (outfit.notes) {
    notesEl.textContent = outfit.notes;
    notesEl.classList.add('visible');
  } else {
    notesEl.classList.remove('visible');
  }

  openModal('modal-view-outfit');
}

async function deleteCurrentOutfit() {
  const outfit = state.outfits.find(o => o.id === state.viewingOutfitId);
  if (!outfit) return;
  if (!confirm(`Delete "${outfit.name}"?`)) return;

  await dbDelete('outfits', state.viewingOutfitId);
  state.outfits = state.outfits.filter(o => o.id !== state.viewingOutfitId);
  closeModal('modal-view-outfit');
  renderOutfits();
  showToast('Outfit deleted');
}

function editOutfitInBuilder() {
  const outfit = state.outfits.find(o => o.id === state.viewingOutfitId);
  if (!outfit) return;

  state.currentOutfit = { ...outfit.items };
  closeModal('modal-view-outfit');
  showView('builder');
  renderOutfitBuilder();
}

// ===== GOOGLE PHOTOS ==================================================
function openGooglePhotos() {
  const savedId = state.settings.googleClientId || localStorage.getItem('cher-google-client-id') || '';
  document.getElementById('google-client-id').value = savedId;

  // Pre-fill settings client id too
  if (savedId && state.googleAccessToken) {
    // Already connected — go straight to photos grid
    document.getElementById('google-auth-section').style.display       = 'none';
    document.getElementById('google-photos-grid-section').style.display = 'block';
  } else {
    document.getElementById('google-auth-section').style.display       = 'block';
    document.getElementById('google-photos-grid-section').style.display = 'none';
  }

  closeModal('modal-add-item');
  openModal('modal-google-photos');

  if (state.googleAccessToken) loadGooglePhotos();
}

function connectGooglePhotos() {
  const clientId = document.getElementById('google-client-id').value.trim();
  if (!clientId) { showToast('Please enter your Google Client ID'); return; }

  localStorage.setItem('cher-google-client-id', clientId);
  state.settings.googleClientId = clientId;

  if (typeof google === 'undefined' || !google.accounts) {
    showToast('Google API not loaded. Check your internet connection.');
    return;
  }

  try {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: 'https://www.googleapis.com/auth/photoslibrary.readonly',
      callback: (response) => {
        if (response.error) {
          console.error('OAuth error:', response.error);
          showToast('Google sign-in failed. Check your Client ID and authorized origins.');
          return;
        }
        state.googleAccessToken = response.access_token;
        document.getElementById('google-auth-section').style.display       = 'none';
        document.getElementById('google-photos-grid-section').style.display = 'block';
        loadGooglePhotos();
      }
    });
    client.requestAccessToken();
  } catch (err) {
    console.error(err);
    showToast('Failed to initialize Google Sign-In. Verify your Client ID.');
  }
}

async function loadGooglePhotos() {
  const loading  = document.getElementById('photos-loading');
  const grid     = document.getElementById('google-photos-grid');
  const errorEl  = document.getElementById('photos-error');

  loading.style.display  = 'block';
  grid.innerHTML         = '';
  errorEl.style.display  = 'none';
  state.selectedGooglePhotos = [];
  updateSelectionInfo();

  try {
    const res  = await fetch('https://photoslibrary.googleapis.com/v1/mediaItems?pageSize=60', {
      headers: { Authorization: `Bearer ${state.googleAccessToken}` }
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || `HTTP ${res.status}`);
    }

    const data = await res.json();
    loading.style.display = 'none';

    if (!data.mediaItems || data.mediaItems.length === 0) {
      grid.innerHTML = '<p style="text-align:center;color:#aaa;padding:30px;grid-column:1/-1;">No photos found in your library.</p>';
      return;
    }

    grid.innerHTML = data.mediaItems.map(photo => `
      <div class="photo-item" data-id="${escapeAttr(photo.id)}" data-url="${escapeAttr(photo.baseUrl)}" data-name="${escapeAttr(photo.filename || 'Photo')}"
           onclick="toggleGooglePhoto(this)">
        <img src="${escapeAttr(photo.baseUrl)}=w200-h200-c" alt="${escapeAttr(photo.filename || 'Photo')}" loading="lazy">
        <div class="check-overlay">✓</div>
      </div>
    `).join('');

  } catch (err) {
    loading.style.display = 'none';
    console.error('Google Photos load error:', err);
    document.getElementById('photos-error-msg').textContent = `Error: ${err.message}`;
    errorEl.style.display = 'flex';
    errorEl.style.gap     = '10px';
    errorEl.style.alignItems = 'center';
    errorEl.style.justifyContent = 'center';
    errorEl.style.flexWrap = 'wrap';
  }
}

function toggleGooglePhoto(el) {
  const id   = el.dataset.id;
  const url  = el.dataset.url;
  const name = el.dataset.name;
  const idx  = state.selectedGooglePhotos.findIndex(p => p.id === id);

  if (idx >= 0) {
    state.selectedGooglePhotos.splice(idx, 1);
    el.classList.remove('selected');
  } else {
    state.selectedGooglePhotos.push({ id, url, name });
    el.classList.add('selected');
  }
  updateSelectionInfo();
}

function updateSelectionInfo() {
  const n  = state.selectedGooglePhotos.length;
  const el = document.getElementById('selection-info');
  el.textContent = n === 0 ? 'Tap photos to select' : `${n} photo${n !== 1 ? 's' : ''} selected`;
}

async function importSelectedPhotos() {
  if (state.selectedGooglePhotos.length === 0) {
    showToast('Select at least one photo to import');
    return;
  }

  const count = state.selectedGooglePhotos.length;
  showToast(`Importing ${count} photo${count !== 1 ? 's' : ''}...`);
  closeModal('modal-google-photos');

  let imported = 0;
  for (const photo of state.selectedGooglePhotos) {
    try {
      const res   = await fetch(`${photo.url}=w800`);
      const blob  = await res.blob();
      const dataUrl = await blobToDataUrl(blob);

      const item = {
        id:        genId(),
        name:      photo.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' '),
        category:  'tops',   // Default — user can edit
        color:     '',
        imageData: dataUrl,
        dateAdded: new Date().toISOString(),
        source:    'google-photos'
      };

      await dbPut('clothing', item);
      state.clothing.unshift(item);
      imported++;
    } catch (err) {
      console.error(`Failed to import ${photo.name}:`, err);
    }
  }

  state.selectedGooglePhotos = [];
  renderCloset();
  showToast(`${imported} item${imported !== 1 ? 's' : ''} added! Tap each to set category. 👗`);
}

function disconnectGoogle() {
  state.googleAccessToken    = null;
  state.selectedGooglePhotos = [];
  document.getElementById('google-auth-section').style.display       = 'block';
  document.getElementById('google-photos-grid-section').style.display = 'none';
  document.getElementById('google-photos-grid').innerHTML             = '';
}

// ===== SETTINGS =======================================================
function openSettings() {
  document.getElementById('settings-client-id').value = state.settings.googleClientId || '';
  updateStorageInfo();
  openModal('modal-settings');
}

function saveSettings() {
  const clientId = document.getElementById('settings-client-id').value.trim();
  state.settings.googleClientId = clientId;
  if (clientId) localStorage.setItem('cher-google-client-id', clientId);
  localStorage.setItem('cher-closet-settings', JSON.stringify(state.settings));
  closeModal('modal-settings');
  showToast('Settings saved');
}

async function updateStorageInfo() {
  const el = document.getElementById('storage-info');
  try {
    const items   = state.clothing.length;
    const outfits = state.outfits.length;
    // Rough size estimate
    const sampleSize = state.clothing.slice(0, 3).reduce((s, i) => s + (i.imageData?.length || 0), 0);
    const avgSize    = items > 0 ? Math.round(sampleSize / Math.min(3, items) / 1024) : 0;
    el.textContent   = `${items} clothing item${items !== 1 ? 's' : ''} · ${outfits} outfit${outfits !== 1 ? 's' : ''} · ~${avgSize * items}KB used`;
  } catch {
    el.textContent = `${state.clothing.length} items · ${state.outfits.length} outfits`;
  }
}

async function clearAllData() {
  if (!confirm('This will permanently delete all your clothing items and saved outfits. Continue?')) return;
  if (!confirm('Are you absolutely sure? This cannot be undone!')) return;

  await dbClear('clothing');
  await dbClear('outfits');
  state.clothing      = [];
  state.outfits       = [];
  state.currentOutfit = {};

  renderCloset();
  renderOutfits();
  renderOutfitBuilder();
  closeModal('modal-settings');
  showToast('All data cleared');
}

// ===== MODAL HELPERS ==================================================
function openModal(id) {
  document.getElementById(id).classList.add('open');
}
function closeModal(id) {
  document.getElementById(id).classList.remove('open');
}
function closeModalOnOverlay(e, id) {
  if (e.target.id === id) closeModal(id);
}

// ===== TOAST ==========================================================
let toastTimer = null;
function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
}

// ===== UTILITIES ======================================================
function genId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function blobToDataUrl(blob) {
  return new Promise((res, rej) => {
    const reader = new FileReader();
    reader.onload  = e => res(e.target.result);
    reader.onerror = () => rej(new Error('FileReader error'));
    reader.readAsDataURL(blob);
  });
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeAttr(str) {
  return String(str || '').replace(/"/g, '&quot;');
}

// ===== KEYBOARD =======================================================
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    // Close topmost open modal
    const modals = document.querySelectorAll('.modal-overlay.open');
    if (modals.length > 0) closeModal(modals[modals.length - 1].id);
  }
});

// ===== START ==========================================================
init();
