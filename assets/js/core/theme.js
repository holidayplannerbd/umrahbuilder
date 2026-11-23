/* ============================================================
   UMRAH BUILDER — CORE / THEME
   Dark/Light mode toggle + save + load
   ============================================================ */

async function toggleTheme() {
  const isDark = document.body.classList.toggle('dark');
  const uid = window.firebaseAuth?.currentUser?.uid;
  try {
    if (uid) {
      localStorage.setItem(`umrah_theme_${uid}`, isDark ? 'dark' : 'light');
      if (typeof dbSaveUserProfile === 'function') {
        await dbSaveUserProfile({ theme: isDark ? 'dark' : 'light' });
      }
    }
  } catch (e) {}
  updateThemeUI(isDark);
  toast(isDark ? '🌙 Night mode ON' : '☀️ Light mode ON', 'info');
}

function updateThemeUI(isDark) {
  const icon = $('themeIcon');
  const label = $('themeLabel');
  const sIcon = $('settingsThemeIcon');
  const sLabel = $('settingsThemeLabel');
  const sBtn = $('settingsThemeBtn');

  if (icon) icon.textContent = isDark ? '☀️' : '🌙';
  if (label) label.textContent = isDark ? 'Day Mode' : 'Night Mode';
  if (sIcon) sIcon.textContent = isDark ? '☀️' : '🌙';
  if (sLabel) sLabel.textContent = isDark ? 'Disable Night Mode' : 'Enable Night Mode';
  if (sBtn) {
    sBtn.classList.toggle('btn-secondary', isDark);
    sBtn.classList.toggle('btn-primary', !isDark);
  }
}

async function loadTheme() {
  try {
    const uid = window.firebaseAuth?.currentUser?.uid;
    let theme = '';
    if (uid) {
      theme = localStorage.getItem(`umrah_theme_${uid}`) || '';
      if (!theme && typeof dbGetUserProfile === 'function') {
        const profile = await dbGetUserProfile();
        theme = profile?.theme || '';
        if (theme) localStorage.setItem(`umrah_theme_${uid}`, theme);
      }
    }
    const isDark = theme === 'dark';
    document.body.classList.toggle('dark', isDark);
    updateThemeUI(isDark);
  } catch (e) {}
}