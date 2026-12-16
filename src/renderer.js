const $ = (id) => document.getElementById(id);
let appState = { profiles: [], settings: {}, account: null, versions: [], latest: null };
let toastTimer;

function toast(message, error = false) {
  const el = $('toast');
  el.textContent = message;
  el.style.borderColor = error ? '#a85667' : '#4b687d';
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 4200);
}

function selectedProfile() {
  return appState.profiles.find((item) => item.id === appState.settings.selectedProfileId) || appState.profiles[0];
}

function applyTheme() {
  document.documentElement.dataset.theme = appState.settings.theme || 'dark';
  const input = document.querySelector(`input[name="theme"][value="${appState.settings.theme || 'dark'}"]`);
  if (input) input.checked = true;
}

function setAccountUI() {
  const name = appState.account?.name || 'Nicht angemeldet';
  $('accountName').textContent = name;
  $('avatar').textContent = appState.account?.name?.slice(0, 1)?.toUpperCase() || '?';
  $('accountStatus').textContent = appState.account ? 'Verbunden' : 'Nicht verbunden';
  $('settingsAccount').textContent = appState.account ? `Angemeldet als ${appState.account.name}` : 'Nicht angemeldet';
  $('accountButton').title = appState.account ? 'Konto verwalten / abmelden' : 'Mit Microsoft anmelden';
  $('settingsAccountButton').textContent = appState.account ? 'Abmelden' : 'Mit Microsoft anmelden';
}

function renderProfileOptions() {
  const profile = selectedProfile();
  const options = appState.profiles.map((item) => `<option value="${escapeHtml(item.id)}" ${item.id === profile?.id ? 'selected' : ''}>${escapeHtml(item.name)}</option>`).join('');
  $('homeProfileSelect').innerHTML = options;
  $('profileCount').textContent = String(appState.profiles.length);
  if (profile) {
    $('homeProfileName').textContent = profile.name;
    $('homeProfileMeta').textContent = `Minecraft Java · ${profile.loader === 'fabric' ? 'Fabric' : 'Vanilla'} · ${profile.preset || 'Eigenes Profil'}`;
    $('homeVersion').textContent = profile.gameVersion;
    $('homeLoader').textContent = profile.loader === 'fabric' ? 'Fabric' : 'Vanilla';
    $('homeRam').textContent = `${appState.settings.ramGb || 4} GB`;
    $('modVersionChip').textContent = `Minecraft ${profile.gameVersion}`;
    $('profilesBadge').textContent = String(appState.profiles.length);
  }
  renderProfileList();
}

function renderProfileList() {
  const active = selectedProfile();
  $('profileList').innerHTML = appState.profiles.map((profile) => `
    <div class="profile-row ${profile.id === active?.id ? 'selected' : ''}">
      <div class="profile-row-icon">${profile.preset === 'SMP' ? '◇' : '⚔'}</div>
      <div class="profile-row-copy"><strong>${escapeHtml(profile.name)}</strong><small>${escapeHtml(profile.gameVersion)} · ${profile.loader === 'fabric' ? 'Fabric' : 'Vanilla'} · ${escapeHtml(profile.preset || '')}</small></div>
      <div class="profile-row-actions"><button class="small-action" data-select-profile="${escapeHtml(profile.id)}">${profile.id === active?.id ? 'Aktiv' : 'Auswählen'}</button>${appState.profiles.length > 1 ? `<button class="small-action danger" data-delete-profile="${escapeHtml(profile.id)}" title="Profil entfernen">×</button>` : ''}</div>
    </div>`).join('');
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

function showPage(name) {
  document.querySelectorAll('.page').forEach((page) => page.classList.toggle('active', page.id === `page-${name}`));
  document.querySelectorAll('.nav-item').forEach((button) => button.classList.toggle('active', button.dataset.page === name));
  const labels = { home: ['WORKSPACE / ÜBERSICHT', 'Guten Tag, Spieler.'], profiles: ['WORKSPACE / PROFILE', 'Deine Installationen.'], mods: ['WORKSPACE / MODS', 'Baue dein Setup.'], settings: ['WORKSPACE / EINSTELLUNGEN', 'Alles nach deinem Stil.'] };
  $('breadcrumb').textContent = labels[name][0];
  $('page-title').textContent = labels[name][1];
}

async function refreshInstalledMods() {
  const profile = selectedProfile();
  if (!profile) return;
  try {
    const mods = await window.hypex.listMods(profile.id);
    $('modCount').textContent = String(mods.length);
    if (!mods.length) {
      $('installedMods').innerHTML = '<div class="empty-state">Noch keine Mods installiert.<br/>Suche links nach Mods auf Modrinth.</div>';
      return;
    }
    $('installedMods').innerHTML = mods.map((mod) => `<div class="installed-row"><span title="${escapeHtml(mod.filename)}">${escapeHtml(mod.filename)}</span><small>${formatBytes(mod.size)}</small><button data-remove-mod="${escapeHtml(mod.filename)}" title="Mod entfernen">×</button></div>`).join('');
  } catch (error) {
    $('installedMods').innerHTML = `<div class="empty-state">${escapeHtml(error.message)}</div>`;
  }
}

function formatBytes(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function loadVersions() {
  try {
    const data = await window.hypex.getVersions();
    appState.versions = data.versions;
    appState.latest = data.latest;
    const releases = data.versions.filter((version) => version.type === 'release');
    $('newGameVersion').innerHTML = releases.map((version) => `<option value="${escapeHtml(version.id)}">${escapeHtml(version.id)}</option>`).join('');
    const profile = selectedProfile();
    if (profile && !releases.some((version) => version.id === profile.gameVersion)) {
      const option = document.createElement('option');
      option.value = profile.gameVersion;
      option.textContent = `${profile.gameVersion} (Profil-Version)`;
      $('newGameVersion').prepend(option);
    }
  } catch (error) {
    $('newGameVersion').innerHTML = '<option value="">Versionen konnten nicht geladen werden</option>';
    toast(`Minecraft-Versionen: ${error.message}`, true);
  }
}

async function login() {
  try {
    const account = await window.hypex.login();
    appState.account = account;
    setAccountUI();
    toast(`Angemeldet als ${account.name}.`);
  } catch (error) {
    toast(error.message || 'Microsoft-Anmeldung fehlgeschlagen.', true);
  }
}

async function accountButtonAction() {
  if (!appState.account) return login();
  if (confirm(`Möchtest du ${appState.account.name} abmelden?`)) {
    try {
      await window.hypex.logout();
      appState.account = null;
      setAccountUI();
      toast('Du wurdest abgemeldet.');
    } catch (error) { toast(error.message, true); }
  }
}

async function createProfile() {
  const name = $('newProfileName').value.trim();
  const gameVersion = $('newGameVersion').value;
  const loader = $('newLoader').value;
  const preset = $('newPreset').value;
  if (!name || !gameVersion) return toast('Bitte Profilnamen und Minecraft-Version auswählen.', true);
  try {
    const result = await window.hypex.createProfile({ name, gameVersion, loader, preset });
    appState.profiles = result.profiles;
    appState.settings = result.settings;
    $('newProfileName').value = '';
    renderProfileOptions();
    await refreshInstalledMods();
    toast(`Profil „${name}“ wurde erstellt.`);
  } catch (error) { toast(error.message, true); }
}

async function selectProfile(id) {
  try {
    appState.settings = await window.hypex.selectProfile(id);
    renderProfileOptions();
    await refreshInstalledMods();
    toast(`Profil „${selectedProfile().name}“ ist jetzt aktiv.`);
  } catch (error) { toast(error.message, true); }
}

async function deleteProfile(id) {
  const profile = appState.profiles.find((item) => item.id === id);
  if (!profile || !confirm(`Profil „${profile.name}“ entfernen? Die Spielstände und Dateien bleiben vorsichtshalber auf dem PC erhalten.`)) return;
  try {
    const result = await window.hypex.deleteProfile(id);
    appState.profiles = result.profiles;
    appState.settings = result.settings;
    renderProfileOptions();
    await refreshInstalledMods();
    toast('Profil wurde aus Hypex entfernt. Die Dateien bleiben erhalten.');
  } catch (error) { toast(error.message, true); }
}

async function saveSettings() {
  const theme = document.querySelector('input[name="theme"]:checked')?.value || 'dark';
  const ramGb = Number($('ramSelect').value);
  try {
    appState.settings = await window.hypex.saveSettings({ theme, ramGb });
    applyTheme();
    renderProfileOptions();
    toast('Einstellungen gespeichert.');
  } catch (error) { toast(error.message, true); }
}

async function startMinecraft() {
  if (!appState.account) return toast('Bitte melde dich zuerst mit deinem Microsoft-Konto an.', true);
  const profile = selectedProfile();
  if (!profile) return toast('Bitte erst ein Profil erstellen.', true);
  $('launchOverlay').hidden = false;
  $('launchMessage').textContent = `${profile.name} wird vorbereitet …`;
  $('launchProgress').style.width = '0%';
  $('launchHint').textContent = 'Beim ersten Start lädt Hypex Minecraft, Java und Fabric herunter.';
  try {
    await window.hypex.launch(profile.id);
  } catch (error) {
    $('launchMessage').textContent = 'Start fehlgeschlagen';
    $('launchHint').textContent = error.message || 'Unbekannter Fehler';
    toast(error.message || 'Minecraft konnte nicht gestartet werden.', true);
  }
}

async function searchMods() {
  const profile = selectedProfile();
  if (!profile) return toast('Bitte erst ein Profil auswählen.', true);
  if (profile.loader !== 'fabric') return toast('Modrinth-Fabric-Mods benötigen ein Fabric-Profil. Wähle oder erstelle eines.', true);
  const query = $('modSearch').value.trim();
  if (!query) return toast('Bitte gib einen Suchbegriff ein.', true);
  $('modResults').innerHTML = '<div class="empty-state">Suche passende Mods auf Modrinth …</div>';
  try {
    const results = await window.hypex.searchMods(query, profile.id);
    if (!results.length) {
      $('modResults').innerHTML = '<div class="empty-state">Keine passenden Mods gefunden. Prüfe Schreibweise oder Minecraft-Version.</div>';
      return;
    }
    $('modResults').innerHTML = results.map((mod) => `
      <article class="mod-card">
        ${mod.iconUrl ? `<img class="mod-icon" src="${escapeHtml(mod.iconUrl)}" alt="" />` : '<div class="mod-icon mod-icon-placeholder">▧</div>'}
        <div class="mod-copy"><strong>${escapeHtml(mod.title)}</strong><p>${escapeHtml(mod.description)}</p><div class="mod-meta">${escapeHtml(mod.author)} · ${Number(mod.downloads || 0).toLocaleString('de-DE')} Downloads</div></div>
        <button class="small-action" data-install-mod="${escapeHtml(mod.projectId)}">Installieren</button>
      </article>`).join('');
  } catch (error) {
    $('modResults').innerHTML = `<div class="empty-state">Modrinth-Suche fehlgeschlagen: ${escapeHtml(error.message)}</div>`;
  }
}

async function installMod(projectId, button) {
  const profile = selectedProfile();
  button.disabled = true;
  button.textContent = 'Lädt …';
  try {
    const result = await window.hypex.installMod(projectId, profile.id);
    toast(`Installiert: ${result.installed.join(', ') || 'Mod'}`);
    await refreshInstalledMods();
    button.textContent = 'Installiert';
  } catch (error) {
    toast(error.message || 'Mod konnte nicht installiert werden.', true);
    button.disabled = false;
    button.textContent = 'Installieren';
  }
}

async function removeMod(filename) {
  const profile = selectedProfile();
  if (!confirm(`Möchtest du ${filename} aus diesem Profil entfernen?`)) return;
  try {
    await window.hypex.removeMod(filename, profile.id);
    await refreshInstalledMods();
    toast('Mod wurde entfernt.');
  } catch (error) { toast(error.message, true); }
}

function bindEvents() {
  document.querySelectorAll('.nav-item').forEach((button) => button.addEventListener('click', () => showPage(button.dataset.page)));
  document.querySelectorAll('[data-open-page]').forEach((button) => button.addEventListener('click', () => showPage(button.dataset.openPage)));
  $('accountButton').addEventListener('click', accountButtonAction);
  $('settingsAccountButton').addEventListener('click', async () => appState.account ? accountButtonAction() : login());
  $('playButton').addEventListener('click', startMinecraft);
  $('manageButton').addEventListener('click', () => showPage('profiles'));
  $('createProfileButton').addEventListener('click', createProfile);
  $('homeProfileSelect').addEventListener('change', (event) => selectProfile(event.target.value));
  $('ramSelect').addEventListener('change', saveSettings);
  document.querySelectorAll('input[name="theme"]').forEach((input) => input.addEventListener('change', saveSettings));
  $('searchModsButton').addEventListener('click', searchMods);
  $('modSearch').addEventListener('keydown', (event) => { if (event.key === 'Enter') searchMods(); });
  $('openInstanceFolder').addEventListener('click', async () => { try { await window.hypex.openInstanceFolder(selectedProfile().id); } catch (error) { toast(error.message, true); } });
  $('hideLaunchOverlay').addEventListener('click', () => { $('launchOverlay').hidden = true; });
  $('profileList').addEventListener('click', (event) => {
    const selectButton = event.target.closest('[data-select-profile]');
    const deleteButton = event.target.closest('[data-delete-profile]');
    if (selectButton) selectProfile(selectButton.dataset.selectProfile);
    if (deleteButton) deleteProfile(deleteButton.dataset.deleteProfile);
  });
  $('modResults').addEventListener('click', (event) => {
    const button = event.target.closest('[data-install-mod]');
    if (button) installMod(button.dataset.installMod, button);
  });
  $('installedMods').addEventListener('click', (event) => {
    const button = event.target.closest('[data-remove-mod]');
    if (button) removeMod(button.dataset.removeMod);
  });
  window.hypex.onLaunchEvent((event) => {
    if (event.type === 'progress' && event.percent !== null) $('launchProgress').style.width = `${event.percent}%`;
    if (event.type === 'status' || event.type === 'progress') {
      $('launchMessage').textContent = event.message;
      $('launchHint').textContent = event.percent === undefined || event.percent === null ? 'Hypex bereitet deine Minecraft-Installation vor.' : `${event.percent}% heruntergeladen`;
    }
    if (event.type === 'closed') {
      $('launchMessage').textContent = 'Minecraft beendet';
      $('launchHint').textContent = event.message;
      $('launchProgress').style.width = '100%';
    }
    if (event.type === 'error') {
      $('launchMessage').textContent = 'Minecraft konnte nicht starten';
      $('launchHint').textContent = event.message;
      toast(event.message, true);
    }
    if (event.type === 'log') console.info('[Hypex Minecraft]', event.message);
  });
}

async function boot() {
  bindEvents();
  try {
    appState = await window.hypex.init();
    applyTheme();
    setAccountUI();
    $('ramSelect').value = String(appState.settings.ramGb || 4);
    renderProfileOptions();
    await loadVersions();
    await refreshInstalledMods();
  } catch (error) {
    toast(`Hypex konnte nicht initialisiert werden: ${error.message}`, true);
  }
}

boot();
