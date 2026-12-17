const $ = (id) => document.getElementById(id);
let appState = { profiles: [], settings: {}, account: null, versions: [], latest: null, appVersion: '0.3.1', presenceUrl: '' };
let presenceState = { configured: false, connected: false, onlineCount: null, message: 'Nicht verbunden' };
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

function currentContentType() {
  return $('contentTypeSelect')?.value || 'mod';
}

function contentTypeLabel(type = currentContentType()) {
  return ({ mod: 'Mods', resourcepack: 'Ressourcenpakete', shader: 'Shader' })[type] || 'Inhalte';
}

function applyTheme() {
  document.documentElement.dataset.theme = appState.settings.theme || 'dark';
  const input = document.querySelector(`input[name="theme"][value="${appState.settings.theme || 'dark'}"]`);
  if (input) input.checked = true;
}

function isAdminUser() {
  return Boolean(appState.account?.uuid && appState.account?.role === 'admin');
}

function renderAdminAccess() {
  const allowed = isAdminUser();
  const nav = $('adminNavItem');
  if (nav) nav.hidden = !allowed;
  if (!allowed && $('page-admin')?.classList.contains('active')) showPage('home');
  if (allowed) {
    $('adminAccountName').textContent = appState.account.name;
    $('adminAccountUuid').textContent = `Minecraft-UUID: ${appState.account.uuid}`;
    loadAdminRoles().catch((error) => toast(error.message, true));
  }
}

async function loadAdminRoles() {
  if (!isAdminUser()) return;
  const roles = await window.hypex.listAdminRoles();
  $('adminRoleCount').textContent = String(roles.length);
  $('adminRoleList').innerHTML = roles.length ? roles.map((item) => `<div class="admin-role-row"><strong>${escapeHtml(item.username)}</strong><span class="role-chip role-${escapeHtml(item.role)}">${escapeHtml(({ player: 'Spieler', creator: 'Creator', supporter: 'Supporter', admin: 'Admin' })[item.role] || item.role)}</span><button class="small-action danger" data-remove-role="${escapeHtml(item.username)}">Entziehen</button></div>`).join('') : '<div class="empty-state">Noch keine zusätzlichen Rollen vergeben.</div>';
}

async function saveAdminRole() {
  if (!isAdminUser()) return toast('Du hast keine Admin-Rechte.', true);
  const username = $('adminPlayerName').value.trim();
  const role = $('adminRoleSelect').value;
  try {
    await window.hypex.setAdminRole(username, role);
    $('adminPlayerName').value = '';
    await loadAdminRoles();
    toast(role === 'player' ? `Zusätzliche Rechte für ${username} entfernt.` : `${username} hat jetzt die Rolle ${role}.`);
  } catch (error) { toast(error.message, true); }
}

function renderPresence() {
  const count = presenceState.connected && Number.isInteger(presenceState.onlineCount) ? `Hypex online: ${presenceState.onlineCount}` : 'Hypex online: –';
  $('presenceCount').textContent = count;
  $('presenceDot').classList.toggle('presence-live', Boolean(presenceState.connected));
  $('presenceDot').classList.toggle('presence-offline', !presenceState.connected);
  $('presencePill').title = presenceState.message || (presenceState.connected ? 'Gemeinsamer Online-Zähler verbunden' : 'Online-Zähler nicht verbunden');
  $('presenceSettingsStatus').textContent = presenceState.connected ? `Live verbunden · ${presenceState.onlineCount} Launcher online` : (presenceState.configured ? `Nicht verbunden: ${presenceState.message}` : 'Nicht verbunden – Online-Zähler noch nicht eingerichtet.');
}

function setAccountUI() {
  const name = appState.account?.name || 'Nicht angemeldet';
  $('accountName').textContent = name;
  $('avatar').textContent = appState.account?.name?.slice(0, 1)?.toUpperCase() || '?';
  $('accountStatus').textContent = appState.account ? 'Verbunden' : 'Nicht verbunden';
  $('settingsAccount').textContent = appState.account ? `Angemeldet als ${appState.account.name}` : 'Nicht angemeldet';
  $('accountButton').title = appState.account ? 'Konto verwalten / abmelden' : 'Mit Microsoft anmelden';
  $('settingsAccountButton').textContent = appState.account ? 'Abmelden' : 'Mit Microsoft anmelden';
  renderAdminAccess();
}

function renderProfileOptions() {
  const profile = selectedProfile();
  const options = appState.profiles.map((item) => `<option value="${escapeHtml(item.id)}" ${item.id === profile?.id ? 'selected' : ''}>${escapeHtml(item.name)}</option>`).join('');
  $('homeProfileSelect').innerHTML = options;
  $('profileCount').textContent = String(appState.profiles.length);
  if (profile) {
    $('homeProfileName').textContent = profile.name;
    $('homeProfileMeta').textContent = `Minecraft Java · ${profile.loader === 'fabric' ? 'Fabric' : 'Vanilla'} · ${profile.preset || 'Eigene Instanz'}`;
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
      <div class="profile-row-icon">${profile.preset === 'SMP' ? '◇' : '▦'}</div>
      <div class="profile-row-copy"><strong>${escapeHtml(profile.name)}</strong><small>${escapeHtml(profile.gameVersion)} · ${profile.loader === 'fabric' ? 'Fabric' : 'Vanilla'} · ${escapeHtml(profile.preset || '')}</small></div>
      <div class="profile-row-actions"><button class="small-action" data-select-profile="${escapeHtml(profile.id)}">${profile.id === active?.id ? 'Aktiv' : 'Auswählen'}</button>${appState.profiles.length > 1 ? `<button class="small-action danger" data-delete-profile="${escapeHtml(profile.id)}" title="Instanz entfernen">×</button>` : ''}</div>
    </div>`).join('');
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

function showPage(name) {
  if (name === 'admin' && !isAdminUser()) return toast('Dieser Bereich ist nur für das Admin-Konto verfügbar.', true);
  document.querySelectorAll('.page').forEach((page) => page.classList.toggle('active', page.id === `page-${name}`));
  document.querySelectorAll('.nav-item').forEach((button) => button.classList.toggle('active', button.dataset.page === name));
  const labels = {
    home: ['WORKSPACE / ÜBERSICHT', 'Guten Tag, Spieler.'],
    profiles: ['WORKSPACE / INSTANZEN', 'Deine Minecraft-Instanzen.'],
    mods: ['WORKSPACE / INHALTE', 'Erweitere dein Setup.'],
    skin: ['WORKSPACE / SKIN-STUDIO', 'Gestalte deinen Minecraft-Skin.'],
    admin: ['HYPEX / ADMIN-CENTER', 'Verwalte Benutzerrechte.'],
    settings: ['WORKSPACE / EINSTELLUNGEN', 'Alles nach deinem Stil.']
  };
  $('breadcrumb').textContent = labels[name][0];
  $('page-title').textContent = labels[name][1];
}

async function refreshInstalledContent() {
  const profile = selectedProfile();
  if (!profile) return;
  const type = currentContentType();
  try {
    const files = await window.hypex.listContent(profile.id, type);
    $('modCount').textContent = String(files.length);
    $('installedHeading').textContent = `Installierte ${contentTypeLabel(type)}`;
    if (!files.length) {
      $('installedMods').innerHTML = `<div class="empty-state">Noch keine ${contentTypeLabel(type)} vorhanden.</div>`;
      return;
    }
    $('installedMods').innerHTML = files.map((file) => `<div class="installed-row"><span title="${escapeHtml(file.filename)}">${escapeHtml(file.filename)}</span><small>${formatBytes(file.size)}</small><button data-remove-content="${escapeHtml(file.filename)}" title="Datei entfernen">×</button></div>`).join('');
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
      option.textContent = `${profile.gameVersion} (Instanz-Version)`;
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
  if (!name || !gameVersion) return toast('Bitte Instanznamen und Minecraft-Version auswählen.', true);
  try {
    const result = await window.hypex.createProfile({ name, gameVersion, loader, preset });
    appState.profiles = result.profiles;
    appState.settings = result.settings;
    $('newProfileName').value = '';
    renderProfileOptions();
    await refreshInstalledContent();
    toast(`Instanz „${name}“ wurde erstellt und gespeichert.`);
  } catch (error) { toast(error.message, true); }
}

async function selectProfile(id) {
  try {
    appState.settings = await window.hypex.selectProfile(id);
    renderProfileOptions();
    await refreshInstalledContent();
    toast(`Instanz „${selectedProfile().name}“ ist jetzt aktiv.`);
  } catch (error) { toast(error.message, true); }
}

async function deleteProfile(id) {
  const profile = appState.profiles.find((item) => item.id === id);
  if (!profile || !confirm(`Instanz „${profile.name}“ aus Hypex entfernen? Spielstände und Dateien bleiben vorsichtshalber auf dem PC erhalten.`)) return;
  try {
    const result = await window.hypex.deleteProfile(id);
    appState.profiles = result.profiles;
    appState.settings = result.settings;
    renderProfileOptions();
    await refreshInstalledContent();
    toast('Instanz wurde aus Hypex entfernt. Die Dateien bleiben erhalten.');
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
  if (!profile) return toast('Bitte erst eine Instanz erstellen.', true);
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

async function searchContent() {
  const profile = selectedProfile();
  if (!profile) return toast('Bitte erst eine Instanz auswählen.', true);
  const type = currentContentType();
  if (type === 'mod' && profile.loader !== 'fabric') return toast('Die Mod-Suche ist aktuell für Fabric-Instanzen eingerichtet. Wähle eine Fabric-Instanz.', true);
  const query = $('modSearch').value.trim();
  if (!query) return toast('Bitte gib einen Suchbegriff ein.', true);
  $('modResults').innerHTML = `<div class="empty-state">Suche passende ${contentTypeLabel(type)} auf Modrinth …</div>`;
  try {
    const results = await window.hypex.searchContent(query, profile.id, type);
    if (!results.length) {
      $('modResults').innerHTML = `<div class="empty-state">Keine passenden ${contentTypeLabel(type)} gefunden. Prüfe Schreibweise oder Minecraft-Version.</div>`;
      return;
    }
    $('modResults').innerHTML = results.map((item) => `
      <article class="mod-card">
        ${item.iconUrl ? `<img class="mod-icon" src="${escapeHtml(item.iconUrl)}" alt="" />` : '<div class="mod-icon mod-icon-placeholder">▧</div>'}
        <div class="mod-copy"><strong>${escapeHtml(item.title)}</strong><p>${escapeHtml(item.description)}</p><div class="mod-meta">${escapeHtml(item.author)} · ${Number(item.downloads || 0).toLocaleString('de-DE')} Downloads</div></div>
        <button class="small-action" data-install-content="${escapeHtml(item.projectId)}">Hinzufügen</button>
      </article>`).join('');
  } catch (error) {
    $('modResults').innerHTML = `<div class="empty-state">Modrinth-Suche fehlgeschlagen: ${escapeHtml(error.message)}</div>`;
  }
}

async function installContent(projectId, button) {
  const profile = selectedProfile();
  const type = currentContentType();
  button.disabled = true;
  button.textContent = 'Lädt …';
  try {
    const result = await window.hypex.installContent(projectId, profile.id, type);
    toast(`Hinzugefügt: ${result.installed.join(', ') || contentTypeLabel(type)}`);
    await refreshInstalledContent();
    button.textContent = 'Hinzugefügt';
  } catch (error) {
    toast(error.message || 'Inhalt konnte nicht installiert werden.', true);
    button.disabled = false;
    button.textContent = 'Hinzufügen';
  }
}

async function removeContent(filename) {
  const profile = selectedProfile();
  const type = currentContentType();
  if (!confirm(`Möchtest du „${filename}“ aus dieser Instanz entfernen?`)) return;
  try {
    await window.hypex.removeContent(filename, profile.id, type);
    await refreshInstalledContent();
    toast('Datei wurde entfernt.');
  } catch (error) { toast(error.message, true); }
}

async function uploadContent() {
  const profile = selectedProfile();
  if (!profile) return toast('Bitte erst eine Instanz auswählen.', true);
  const type = currentContentType();
  try {
    const result = await window.hypex.uploadContent(profile.id, type);
    if (result.canceled) return;
    await refreshInstalledContent();
    toast(`${result.filename} wurde zur Instanz hinzugefügt.`);
  } catch (error) { toast(error.message || 'Datei konnte nicht hinzugefügt werden.', true); }
}

function showUpdateDialog(version, releaseNotes) {
  $('updateVersion').textContent = `Hypex ${version} wurde heruntergeladen`;
  $('updateNotes').textContent = releaseNotes?.trim() || 'Dieses Update enthält Verbesserungen und Fehlerbehebungen.';
  $('updateOverlay').hidden = false;
}

let skinOriginalImage = null;
let skinImageData = null;
let skinPainting = false;
let skinEraseMode = false;
let skinLastSource = 'empty';

function skinCanvases() { return { editor: $('skinEditorCanvas'), preview: $('skinPreviewCanvas') }; }
function drawSkinCanvases() {
  const { editor, preview } = skinCanvases();
  const ctx = editor.getContext('2d');
  ctx.clearRect(0, 0, 64, 64);
  if (skinImageData) ctx.putImageData(skinImageData, 0, 0);
  const pctx = preview.getContext('2d');
  pctx.imageSmoothingEnabled = false;
  pctx.clearRect(0, 0, preview.width, preview.height);
  if (skinImageData) {
    const temp = document.createElement('canvas'); temp.width = 64; temp.height = 64;
    temp.getContext('2d').putImageData(skinImageData, 0, 0);
    pctx.drawImage(temp, 0, 0, preview.width, preview.height);
  }
}
function setSkinFromImage(image, label='Eigener Skin') {
  const temp = document.createElement('canvas'); temp.width = 64; temp.height = 64;
  const ctx = temp.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(image, 0, 0, 64, 64);
  skinImageData = ctx.getImageData(0, 0, 64, 64);
  skinOriginalImage = new Image(); skinOriginalImage.src = temp.toDataURL('image/png');
  skinLastSource = 'image';
  $('skinPreviewName').textContent = label;
  drawSkinCanvases();
  $('skinSearchStatus').textContent = `${label} geladen. Du kannst jetzt Pixel bearbeiten.`;
}
async function searchMinecraftSkin() {
  const username = $('skinPlayerSearch').value.trim();
  if (!/^[A-Za-z0-9_]{3,16}$/.test(username)) return toast('Bitte gib einen gültigen Minecraft-Namen ein (3–16 Zeichen).', true);
  $('skinSearchStatus').textContent = `Suche Skin von ${username} …`;
  $('skinSearchButton').disabled = true;
  try {
    const profileResponse = await fetch(`https://api.mojang.com/users/profiles/minecraft/${encodeURIComponent(username)}`);
    if (profileResponse.status === 404) throw new Error('Spielername wurde nicht gefunden.');
    if (!profileResponse.ok) throw new Error('Mojang-Spielersuche ist gerade nicht erreichbar.');
    const profile = await profileResponse.json();
    const skinResponse = await fetch(`https://sessionserver.mojang.com/session/minecraft/profile/${profile.id}`);
    if (!skinResponse.ok) throw new Error('Skin-Profil konnte nicht geladen werden.');
    const data = await skinResponse.json();
    const property = (data.properties || []).find((item) => item.name === 'textures');
    if (!property) throw new Error('Für diesen Spieler wurde kein Skin gefunden.');
    const decoded = JSON.parse(atob(property.value));
    const skinUrl = decoded.textures?.SKIN?.url;
    if (!skinUrl) throw new Error('Der Spieler verwendet aktuell keinen abrufbaren Skin.');
    const image = new Image(); image.crossOrigin = 'anonymous';
    await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = () => reject(new Error('Skin-Bild konnte nicht geladen werden.')); image.src = skinUrl; });
    setSkinFromImage(image, profile.name);
    skinLastSource = 'remote';
  } catch (error) {
    $('skinSearchStatus').textContent = error.message || 'Skin konnte nicht geladen werden.';
    toast(error.message || 'Skin-Suche fehlgeschlagen.', true);
  } finally { $('skinSearchButton').disabled = false; }
}
function paintSkinAt(event) {
  if (!skinImageData) return toast('Suche zuerst einen Skin oder importiere eine PNG-Datei.', true);
  const canvas = $('skinEditorCanvas'); const rect = canvas.getBoundingClientRect();
  const x = Math.floor((event.clientX - rect.left) / rect.width * 64);
  const y = Math.floor((event.clientY - rect.top) / rect.height * 64);
  const brush = Number($('skinBrush').value || 1);
  const color = $('skinColor').value;
  const r = parseInt(color.slice(1,3),16), g = parseInt(color.slice(3,5),16), b = parseInt(color.slice(5,7),16);
  for (let dy=0; dy<brush; dy++) for (let dx=0; dx<brush; dx++) {
    const px=x+dx, py=y+dy; if(px<0||px>=64||py<0||py>=64) continue;
    const i=(py*64+px)*4;
    skinImageData.data[i]=skinEraseMode?0:r; skinImageData.data[i+1]=skinEraseMode?0:g; skinImageData.data[i+2]=skinEraseMode?0:b; skinImageData.data[i+3]=skinEraseMode?0:255;
  }
  drawSkinCanvases();
}
function downloadEditedSkin() {
  if (!skinImageData) return toast('Es ist noch kein Skin geladen.', true);
  const canvas = document.createElement('canvas'); canvas.width=64; canvas.height=64;
  canvas.getContext('2d').putImageData(skinImageData,0,0);
  const link=document.createElement('a'); link.download='hypex-skin.png'; link.href=canvas.toDataURL('image/png'); link.click();
}
function importSkinFile(file) {
  if (!file) return;
  if (file.type !== 'image/png') return toast('Bitte eine PNG-Skin-Datei auswählen.', true);
  const image = new Image(); image.onload=()=>{ setSkinFromImage(image, file.name); skinLastSource='upload'; }; image.onerror=()=>toast('Die PNG-Datei konnte nicht gelesen werden.',true);
  image.src=URL.createObjectURL(file);
}
function resetSkinEditor() {
  if (!skinOriginalImage) return toast('Es gibt keinen ursprünglichen Skin zum Zurücksetzen.', true);
  setSkinFromImage(skinOriginalImage, $('skinPreviewName').textContent);
}

function bindEvents() {
  $('adminSaveRoleButton').addEventListener('click', saveAdminRole);
  $('adminRoleList').addEventListener('click', async (event) => {
    const button = event.target.closest('[data-remove-role]');
    if (!button || !isAdminUser()) return;
    try { await window.hypex.setAdminRole(button.dataset.removeRole, 'player'); await loadAdminRoles(); toast(`Rechte für ${button.dataset.removeRole} entfernt.`); } catch (error) { toast(error.message, true); }
  });
  $('savePresenceUrlButton').addEventListener('click', async () => {
    try { const result = await window.hypex.savePresenceUrl($('presenceServerUrl').value); presenceState = result.presence; renderPresence(); toast(result.url ? 'Präsenz-Server-Adresse gespeichert.' : 'Online-Zähler deaktiviert.'); } catch (error) { toast(error.message, true); }
  });
  $('skinSearchButton').addEventListener('click', searchMinecraftSkin);
  $('skinPlayerSearch').addEventListener('keydown', (event) => { if (event.key === 'Enter') searchMinecraftSkin(); });
  $('skinFileInput').addEventListener('change', (event) => importSkinFile(event.target.files?.[0]));
  $('skinDownloadButton').addEventListener('click', downloadEditedSkin);
  $('skinResetButton').addEventListener('click', resetSkinEditor);
  $('skinApplyButton').addEventListener('click', () => { if (!skinImageData) return toast('Lade zuerst einen Skin.', true); window.hypex.openExternal('https://www.minecraft.net/msaprofile/mygames/editskin').then(() => toast('Minecraft-Skin-Seite wurde geöffnet.')).catch((error) => toast(error.message, true)); });
  $('skinEraserButton').addEventListener('click', () => { skinEraseMode = !skinEraseMode; $('skinEraserButton').textContent = skinEraseMode ? 'Radierer aktiv' : 'Radierer'; });
  const skinEditor = $('skinEditorCanvas');
  skinEditor.addEventListener('pointerdown', (event) => { skinPainting=true; skinEditor.setPointerCapture?.(event.pointerId); paintSkinAt(event); });
  skinEditor.addEventListener('pointermove', (event) => { if (skinPainting) paintSkinAt(event); });
  skinEditor.addEventListener('pointerup', () => { skinPainting=false; });
  skinEditor.addEventListener('pointercancel', () => { skinPainting=false; });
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
  $('searchModsButton').addEventListener('click', searchContent);
  $('modSearch').addEventListener('keydown', (event) => { if (event.key === 'Enter') searchContent(); });
  $('contentTypeSelect').addEventListener('change', async () => {
    const type = currentContentType();
    $('modSearch').placeholder = type === 'mod' ? 'Mods suchen … z. B. Zoomify, Sodium' : type === 'resourcepack' ? 'Ressourcenpakete suchen …' : 'Shader suchen …';
    $('contentTypeChip').textContent = contentTypeLabel(type);
    $('contentIntroLabel').textContent = type === 'mod' ? 'MODRINTH · FABRIC' : type === 'resourcepack' ? 'MODRINTH · RESSOURCENPAKETE' : 'MODRINTH · SHADER';
    $('contentIntroTitle').textContent = type === 'mod' ? 'Mod-Bibliothek' : type === 'resourcepack' ? 'Ressourcenpakete' : 'Shader-Bibliothek';
    $('contentIntroText').textContent = type === 'mod' ? 'Finde Mods passend zur Minecraft-Version deiner Fabric-Instanz.' : type === 'resourcepack' ? 'Finde Ressourcenpakete passend zur Minecraft-Version deiner Instanz.' : 'Finde Shaderpacks für deine Minecraft-Version. Zum Spielen wird meist zusätzlich ein passender Grafik-Loader wie Iris benötigt.';
    $('modResults').innerHTML = '<div class="empty-state">Gib einen Suchbegriff ein, um passende Projekte auf Modrinth zu finden.</div>';
    await refreshInstalledContent();
  });
  $('uploadContentButton').addEventListener('click', uploadContent);
  $('openInstanceFolder').addEventListener('click', async () => { try { await window.hypex.openInstanceFolder(selectedProfile().id); } catch (error) { toast(error.message, true); } });
  $('hideLaunchOverlay').addEventListener('click', () => { $('launchOverlay').hidden = true; });
  $('profileList').addEventListener('click', (event) => {
    const selectButton = event.target.closest('[data-select-profile]');
    const deleteButton = event.target.closest('[data-delete-profile]');
    if (selectButton) selectProfile(selectButton.dataset.selectProfile);
    if (deleteButton) deleteProfile(deleteButton.dataset.deleteProfile);
  });
  $('modResults').addEventListener('click', (event) => {
    const button = event.target.closest('[data-install-content]');
    if (button) installContent(button.dataset.installContent, button);
  });
  $('installedMods').addEventListener('click', (event) => {
    const button = event.target.closest('[data-remove-content]');
    if (button) removeContent(button.dataset.removeContent);
  });
  $('laterUpdateButton').addEventListener('click', () => { $('updateOverlay').hidden = true; });
  $('installUpdateButton').addEventListener('click', async () => {
    try { await window.hypex.installUpdate(); } catch (error) { toast(error.message, true); }
  });

  window.hypex.onLaunchEvent((event) => {
    if (event.type === 'presence-status' && event.presence) { presenceState = event.presence; renderPresence(); }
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
    if (event.type === 'update-available') toast(event.message);
    if (event.type === 'update-progress') toast(event.message);
    if (event.type === 'update-downloaded') showUpdateDialog(event.version, event.releaseNotes);
    if (event.type === 'update-error') toast(event.message, true);
  });
}

async function boot() {
  bindEvents();
  try {
    appState = await window.hypex.init();
    applyTheme();
    setAccountUI();
    $('presenceServerUrl').value = appState.presenceUrl || '';
    presenceState = await window.hypex.getPresenceStatus();
    renderPresence();
    $('ramSelect').value = String(appState.settings.ramGb || 4);
    $('appVersionLabel').textContent = `HYPEX · BUILD ${appState.appVersion || '0.3.1'}`;
    renderProfileOptions();
    await loadVersions();
    await refreshInstalledContent();
  } catch (error) {
    toast(`Hypex konnte nicht initialisiert werden: ${error.message}`, true);
  }
}

boot();
