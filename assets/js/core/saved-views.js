let savedViewsReadWarningShown = false;

function getSavedViewsStorageKey(scope) {
  const uid = window.firebaseAuth?.currentUser?.uid || 'guest';
  return `umrah_saved_views_${uid}_${scope}`;
}

function readSavedViews(scope) {
  try {
    const raw = localStorage.getItem(getSavedViewsStorageKey(scope));
    if (!raw) return Object.create(null);
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Saved view data is not an object.');
    }
    const views = Object.create(null);
    Object.entries(parsed).forEach(([name, value]) => {
      if (value && typeof value === 'object' && !Array.isArray(value) &&
          value.filters && typeof value.filters === 'object' && !Array.isArray(value.filters)) {
        views[name] = value;
      }
    });
    return views;
  } catch (error) {
    console.warn('Could not read saved filters:', error);
    if (!savedViewsReadWarningShown) {
      savedViewsReadWarningShown = true;
      toast('Saved filters could not be loaded.', 'error');
    }
    return Object.create(null);
  }
}

function populateSavedViewSelect(scope, selectId) {
  const select = $(selectId);
  if (!select) return;
  const selected = select.value;
  const views = readSavedViews(scope);
  select.querySelectorAll('option:not(:first-child)').forEach(option => option.remove());
  Object.keys(views).sort((a, b) => a.localeCompare(b)).forEach(name => {
    const option = document.createElement('option');
    option.value = name;
    option.textContent = name;
    select.appendChild(option);
  });
  select.value = Object.prototype.hasOwnProperty.call(views, selected) ? selected : '';
}

function promptSaveFilterView(scope, filters, selectId) {
  const name = window.prompt('Name this saved view:');
  if (!name || !name.trim()) return;
  const normalizedName = name.trim().slice(0, 40);
  const views = readSavedViews(scope);
  if (Object.prototype.hasOwnProperty.call(views, normalizedName) &&
      !window.confirm(`Replace the saved view "${normalizedName}"?`)) return;

  views[normalizedName] = { filters, updatedAt: Date.now() };
  try {
    localStorage.setItem(getSavedViewsStorageKey(scope), JSON.stringify(views));
  } catch (error) {
    console.warn('Could not save filter view:', error);
    toast('Saved filter could not be stored in this browser.', 'error');
    return;
  }
  populateSavedViewSelect(scope, selectId);
  const select = $(selectId);
  if (select) select.value = normalizedName;
  toast(`Saved view "${normalizedName}".`, 'success');
}

function getSavedFilterView(scope, name) {
  if (!name) return null;
  const views = readSavedViews(scope);
  return Object.prototype.hasOwnProperty.call(views, name) ? views[name].filters : null;
}
