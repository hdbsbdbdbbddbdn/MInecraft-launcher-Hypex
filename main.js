import { app, BrowserWindow, ipcMain, safeStorage, shell, dialog } from 'electron';
import { autoUpdater } from 'electron-updater';
import { Launcher, MicrosoftAuth } from 'eml-lib';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_NAME = 'HypexLauncher';
const MODRINTH_API = 'https://api.modrinth.com/v2';
const MODRINTH_UA = 'HypexLauncher/0.3.1 (desktop launcher)';
const MAX_UPLOAD_BYTES = 500 * 1024 * 1024;
let mainWindow;
let microsoftAccount = null;
let runningLauncher = false;
let presenceTimer = null;
let presenceClientId = null;
let presenceState = { configured: false, connected: false, onlineCount: null, message: 'Nicht verbunden' };

const defaultSettings = {
  theme: 'dark',
  ramGb: 4,
  selectedProfileId: 'pvp-fabric',
  presenceUrl: ''
};

const CONTENT_TYPES = {
  mod: { folder: 'mods', label: 'Mods', extensions: ['.jar'] },
  resourcepack: { folder: 'resourcepacks', label: 'Ressourcenpakete', extensions: ['.zip'] },
  shader: { folder: 'shaderpacks', label: 'Shader', extensions: ['.zip'] }
};

function sendEvent(type, message, extra = {}) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('minecraft:event', { type, message, ...extra });
  }
}

function dataFile(name) {
  return path.join(app.getPath('userData'), name);
}

async function readJson(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch {
    return fallback;
  }
}

async function writeJson(file, value) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(value, null, 2), 'utf8');
}

function isAdminAccount(account = microsoftAccount) {
  // Alpha-Regel gemäß Projektvorgabe: nur ein verifiziert angemeldeter Minecraft-Name
  // mit kleingeschriebenem „j“ am Anfang erhält lokal Admin-Rechte.
  return Boolean(account?.uuid && typeof account.name === 'string' && account.name.startsWith('j'));
}

async function getAdminRoles() {
  return await readJson(dataFile('user-roles.json'), {});
}

async function getAccountRole(account = microsoftAccount) {
  if (!account?.uuid || !account?.name) return 'player';
  if (isAdminAccount(account)) return 'admin';
  const roles = await getAdminRoles();
  return roles[String(account.name).toLowerCase()] || 'player';
}

async function requireAdmin() {
  if (await getAccountRole() !== 'admin') throw new Error('Zugriff verweigert. Du hast keine Admin-Rechte.');
}

function normalizePresenceUrl(raw) {
  const value = String(raw || '').trim();
  if (!value) return '';
  let parsed;
  try { parsed = new URL(value); } catch { throw new Error('Bitte gib eine gültige Server-Adresse ein.'); }
  const localHost = ['localhost', '127.0.0.1'].includes(parsed.hostname);
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && localHost)) {
    throw new Error('Bitte verwende eine HTTPS-Adresse. HTTP ist nur für localhost erlaubt.');
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) throw new Error('Die Server-Adresse darf keine Zugangsdaten, Suchparameter oder Fragmente enthalten.');
  return parsed.origin + parsed.pathname.replace(/\/$/, '');
}

async function getPresenceClientId() {
  if (presenceClientId) return presenceClientId;
  const file = dataFile('presence-client-id.txt');
  try {
    const stored = (await fs.readFile(file, 'utf8')).trim();
    if (/^[0-9a-f-]{36}$/i.test(stored)) presenceClientId = stored;
  } catch { /* neue Installation */ }
  if (!presenceClientId) {
    presenceClientId = randomUUID();
    await fs.writeFile(file, presenceClientId, 'utf8');
  }
  return presenceClientId;
}

async function updatePresence() {
  const settings = await getSettings();
  const baseUrl = normalizePresenceUrl(settings.presenceUrl || '');
  if (!baseUrl) {
    presenceState = { configured: false, connected: false, onlineCount: null, message: 'Online-Zähler nicht eingerichtet' };
    sendEvent('presence-status', 'Online-Zähler nicht eingerichtet', { presence: presenceState });
    return presenceState;
  }
  presenceState = { ...presenceState, configured: true, connected: false, message: 'Verbinde …' };
  try {
    const clientId = await getPresenceClientId();
    const heartbeat = await fetch(`${baseUrl}/heartbeat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientId })
    });
    if (!heartbeat.ok) throw new Error(`Heartbeat fehlgeschlagen (${heartbeat.status}).`);
    const statsResponse = await fetch(`${baseUrl}/stats`, { headers: { 'Accept': 'application/json' } });
    if (!statsResponse.ok) throw new Error(`Online-Zahl nicht abrufbar (${statsResponse.status}).`);
    const stats = await statsResponse.json();
    const count = Number(stats.online);
    if (!Number.isInteger(count) || count < 0) throw new Error('Der Präsenz-Server hat eine ungültige Nutzerzahl gesendet.');
    presenceState = { configured: true, connected: true, onlineCount: count, message: 'Live verbunden' };
  } catch (error) {
    presenceState = { configured: true, connected: false, onlineCount: null, message: error?.message || 'Verbindung fehlgeschlagen' };
  }
  sendEvent('presence-status', presenceState.message, { presence: presenceState });
  return presenceState;
}

function startPresenceService() {
  if (presenceTimer) clearInterval(presenceTimer);
  updatePresence().catch(() => {});
  presenceTimer = setInterval(() => updatePresence().catch(() => {}), 25000);
}

async function stopPresenceService() {
  if (presenceTimer) clearInterval(presenceTimer);
  presenceTimer = null;
  const settings = await getSettings().catch(() => ({}));
  const baseUrl = normalizePresenceUrl(settings.presenceUrl || '');
  if (!baseUrl || !presenceClientId) return;
  try {
    await fetch(`${baseUrl}/goodbye`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clientId: presenceClientId }), signal: AbortSignal.timeout(1500) });
  } catch { /* Ablauf per TTL entfernt verlassene Clients ebenfalls */ }
}

function cleanSlug(value) {
  const slug = String(value || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  if (!slug) throw new Error('Bitte gib einen gültigen Instanznamen ein.');
  return slug;
}

async function fetchJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      'User-Agent': MODRINTH_UA,
      ...(options.headers || {})
    }
  });
  if (!response.ok) {
    const details = await response.text().catch(() => '');
    throw new Error(`Anfrage fehlgeschlagen (${response.status}): ${details.slice(0, 180)}`);
  }
  return response.json();
}

let manifestCache = null;
async function fetchMinecraftManifest() {
  if (!manifestCache || Date.now() - manifestCache.time > 10 * 60 * 1000) {
    const manifest = await fetchJson('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json');
    manifestCache = { time: Date.now(), value: manifest };
  }
  return manifestCache.value;
}

async function getProfiles() {
  const file = dataFile('profiles.json');
  let profiles = await readJson(file, null);
  if (!Array.isArray(profiles) || profiles.length === 0) {
    const manifest = await fetchMinecraftManifest();
    const latest = manifest.latest?.release || 'latest_release';
    profiles = [
      { id: 'pvp-fabric', slug: 'pvp-fabric', name: 'PvP Fabric', gameVersion: latest, loader: 'fabric', preset: 'PvP', createdAt: Date.now() },
      { id: 'vanilla-smp', slug: 'vanilla-smp', name: 'Vanilla SMP', gameVersion: latest, loader: 'vanilla', preset: 'SMP', createdAt: Date.now() }
    ];
    await writeJson(file, profiles);
  }
  return profiles;
}

async function getSettings() {
  const stored = await readJson(dataFile('settings.json'), {});
  const merged = { ...defaultSettings, ...stored };
  const systemCap = Math.max(1, Math.min(16, Math.floor((os.totalmem() / (1024 ** 3)) * 0.6)));
  merged.ramGb = Math.min(Math.max(1, Math.round(Number(merged.ramGb) || 4)), systemCap);
  if (!['dark', 'light', 'purple'].includes(merged.theme)) merged.theme = 'dark';
  return merged;
}

async function loadStoredAccount() {
  if (!safeStorage.isEncryptionAvailable()) return;
  try {
    const encrypted = await fs.readFile(dataFile('account.bin'));
    microsoftAccount = JSON.parse(safeStorage.decryptString(encrypted));
  } catch {
    microsoftAccount = null;
  }
}

async function saveAccount(account) {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('Windows bietet gerade keine sichere lokale Verschlüsselung. Bitte starte Windows neu und versuche es erneut.');
  }
  const encrypted = safeStorage.encryptString(JSON.stringify(account));
  await fs.writeFile(dataFile('account.bin'), encrypted);
  microsoftAccount = account;
}

async function getSelectedProfile(profileId) {
  const profiles = await getProfiles();
  const settings = await getSettings();
  const id = profileId || settings.selectedProfileId;
  const profile = profiles.find((item) => item.id === id) || profiles[0];
  if (!profile) throw new Error('Es ist noch keine Instanz vorhanden.');
  return profile;
}

function instancePath(profile) {
  return path.join(os.homedir(), `.${ROOT_NAME}`, profile.slug);
}

function getContentConfig(contentType) {
  const config = CONTENT_TYPES[contentType];
  if (!config) throw new Error('Unbekannter Inhaltstyp.');
  return config;
}

function contentPath(profile, contentType) {
  return path.join(instancePath(profile), getContentConfig(contentType).folder);
}

function safeContentFilename(filename, contentType) {
  const config = getContentConfig(contentType);
  const original = String(filename || '');
  const base = path.basename(original);
  const extension = path.extname(base).toLowerCase();
  if (!base || base !== original || base.includes('..') || !config.extensions.includes(extension)) {
    throw new Error(`Ungültige Datei für ${config.label}. Erlaubt: ${config.extensions.join(', ')}.`);
  }
  return base;
}

async function getFabricLoaderVersion(gameVersion) {
  const list = await fetchJson(`https://meta.fabricmc.net/v2/versions/loader/${encodeURIComponent(gameVersion)}`);
  const stable = list.find((entry) => entry.loader?.stable) || list[0];
  if (!stable?.loader?.version) throw new Error(`Für Minecraft ${gameVersion} wurde keine Fabric-Version gefunden.`);
  return stable.loader.version;
}

async function fetchModrinthVersion(projectId, profile, contentType) {
  const params = new URLSearchParams({
    game_versions: JSON.stringify([profile.gameVersion])
  });
  if (contentType === 'mod') {
    if (profile.loader !== 'fabric') {
      throw new Error('Mods werden in dieser Version für Fabric-Instanzen unterstützt. Erstelle oder wähle eine Fabric-Instanz.');
    }
    params.set('loaders', JSON.stringify(['fabric']));
  }
  const versions = await fetchJson(`${MODRINTH_API}/project/${encodeURIComponent(projectId)}/version?${params}`);
  if (!Array.isArray(versions) || !versions.length) {
    throw new Error(`Keine passende Version für Minecraft ${profile.gameVersion} gefunden.`);
  }
  return versions[0];
}

async function downloadContentFile(file, profile, contentType, installed) {
  if (!file?.url || !file?.filename) return;
  const fileName = safeContentFilename(file.filename, contentType);
  if (installed.has(fileName)) return;
  const downloadUrl = new URL(file.url);
  if (downloadUrl.protocol !== 'https:' || downloadUrl.hostname !== 'cdn.modrinth.com') {
    throw new Error('Die Datei hat eine unerwartete Download-Adresse.');
  }
  const response = await fetch(downloadUrl);
  if (!response.ok) throw new Error(`Download fehlgeschlagen (${response.status}).`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > MAX_UPLOAD_BYTES) throw new Error('Die heruntergeladene Datei ist größer als 500 MB.');
  const targetDir = contentPath(profile, contentType);
  await fs.mkdir(targetDir, { recursive: true });
  const target = path.join(targetDir, fileName);
  try {
    await fs.access(target);
    installed.add(fileName);
    return;
  } catch {
    // Datei ist noch nicht vorhanden.
  }
  await fs.writeFile(target, bytes);
  installed.add(fileName);
}

async function downloadModVersion(version, profile, installed, depth = 0) {
  if (depth > 8) return;
  for (const dependency of (version.dependencies || [])) {
    if (dependency.dependency_type !== 'required') continue;
    let depVersion = null;
    if (dependency.version_id) {
      depVersion = await fetchJson(`${MODRINTH_API}/version/${encodeURIComponent(dependency.version_id)}`);
    } else if (dependency.project_id) {
      depVersion = await fetchModrinthVersion(dependency.project_id, profile, 'mod');
    }
    if (depVersion) await downloadModVersion(depVersion, profile, installed, depth + 1);
  }
  const file = (version.files || []).find((item) => item.primary) || version.files?.[0];
  await downloadContentFile(file, profile, 'mod', installed);
}

async function searchModrinth(query, profile, contentType) {
  const type = getContentConfig(contentType);
  if (contentType === 'mod' && profile.loader !== 'fabric') {
    throw new Error('Die Mod-Suche ist aktuell für Fabric-Instanzen eingerichtet.');
  }
  const facets = [[`project_type:${contentType}`], [`versions:${profile.gameVersion}`]];
  if (contentType === 'mod') facets.push(['categories:fabric']);
  const params = new URLSearchParams({
    query: String(query || '').trim(),
    facets: JSON.stringify(facets),
    index: 'downloads',
    limit: '20'
  });
  const data = await fetchJson(`${MODRINTH_API}/search?${params}`);
  return (data.hits || []).map((hit) => ({
    projectId: hit.project_id,
    slug: hit.slug,
    title: hit.title,
    description: hit.description,
    iconUrl: hit.icon_url,
    downloads: hit.downloads,
    author: hit.author,
    projectType: hit.project_type,
    categories: hit.categories || [],
    contentLabel: type.label
  }));
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 1050,
    minHeight: 700,
    backgroundColor: '#0b1020',
    title: 'Hypex Launcher',
    icon: path.join(__dirname, '../assets/hypex.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  mainWindow.loadFile(path.join(__dirname, '../src/index.html'));
}

function setupAutoUpdates() {
  if (!app.isPackaged || process.platform !== 'win32') return;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowPrerelease = false;
  autoUpdater.on('checking-for-update', () => sendEvent('update-checking', 'Suche nach Hypex-Updates …'));
  autoUpdater.on('update-available', (info) => {
    sendEvent('update-available', `Hypex ${info.version} ist verfügbar. Das Update wird heruntergeladen.`, {
      version: info.version,
      releaseNotes: ''
    });
  });
  autoUpdater.on('update-not-available', () => sendEvent('update-not-available', 'Hypex ist auf dem neuesten Stand.'));
  autoUpdater.on('download-progress', (progress) => {
    sendEvent('update-progress', `Hypex-Update wird heruntergeladen: ${Math.round(progress.percent || 0)} %`, {
      percent: Math.round(progress.percent || 0)
    });
  });
  autoUpdater.on('update-downloaded', (info) => {
    let notes = info.releaseNotes || 'Dieses Update enthält Verbesserungen und Fehlerbehebungen.';
    if (Array.isArray(notes)) notes = notes.map((entry) => entry.note || '').filter(Boolean).join('\n\n');
    sendEvent('update-downloaded', `Hypex ${info.version} wurde heruntergeladen.`, {
      version: info.version,
      releaseNotes: String(notes).slice(0, 6000)
    });
  });
  autoUpdater.on('error', (error) => {
    sendEvent('update-error', `Update konnte nicht geprüft oder geladen werden: ${error?.message || 'Unbekannter Fehler'}`);
  });
  setTimeout(() => {
    autoUpdater.checkForUpdates().catch((error) => {
      sendEvent('update-error', `Update-Prüfung fehlgeschlagen: ${error?.message || 'Unbekannter Fehler'}`);
    });
  }, 4500);
}

app.whenReady().then(async () => {
  await loadStoredAccount();
  createWindow();
  startPresenceService();
  setupAutoUpdates();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => { stopPresenceService().catch(() => {}); });

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.handle('app:init', async () => {
  const [profiles, settings] = await Promise.all([getProfiles(), getSettings()]);
  return {
    profiles,
    settings,
    account: microsoftAccount ? { name: microsoftAccount.name || 'Microsoft-Konto', uuid: microsoftAccount.uuid || null, role: await getAccountRole(microsoftAccount) } : null,
    presenceUrl: settings.presenceUrl || '',
    minecraftRoot: path.join(os.homedir(), `.${ROOT_NAME}`),
    appVersion: app.getVersion()
  };
});

ipcMain.handle('minecraft:versions', async () => {
  const manifest = await fetchMinecraftManifest();
  return {
    latest: manifest.latest,
    versions: manifest.versions
      .filter((entry) => entry.type === 'release' || entry.type === 'snapshot')
      .slice(0, 180)
      .map(({ id, type, releaseTime }) => ({ id, type, releaseTime }))
  };
});

ipcMain.handle('account:login', async () => {
  if (!mainWindow) throw new Error('Launcherfenster ist nicht bereit.');
  const auth = new MicrosoftAuth(mainWindow);
  try {
    const account = await auth.auth();
    await saveAccount(account);
    return { name: account.name || 'Minecraft-Spieler', uuid: account.uuid || null, role: await getAccountRole(account) };
  } catch (error) {
    throw new Error(error?.message || 'Microsoft-Anmeldung wurde abgebrochen oder ist fehlgeschlagen.');
  }
});

ipcMain.handle('account:logout', async () => {
  microsoftAccount = null;
  await fs.rm(dataFile('account.bin'), { force: true });
  return true;
});

ipcMain.handle('admin:roles:list', async () => {
  await requireAdmin();
  const roles = await getAdminRoles();
  return Object.entries(roles).map(([username, role]) => ({ username, role }));
});

ipcMain.handle('admin:roles:set', async (_event, input) => {
  await requireAdmin();
  const username = String(input?.username || '').trim();
  const role = String(input?.role || 'player');
  if (!/^[A-Za-z0-9_]{3,16}$/.test(username)) throw new Error('Bitte gib einen gültigen Minecraft-Namen ein.');
  if (!['player', 'creator', 'supporter', 'admin'].includes(role)) throw new Error('Diese Benutzerrolle ist nicht erlaubt.');
  const roles = await getAdminRoles();
  const key = username.toLowerCase();
  if (role === 'player') delete roles[key];
  else roles[key] = role;
  await writeJson(dataFile('user-roles.json'), roles);
  return Object.entries(roles).map(([name, assignedRole]) => ({ username: name, role: assignedRole }));
});

ipcMain.handle('presence:url:set', async (_event, rawUrl) => {
  const url = normalizePresenceUrl(rawUrl);
  const settings = await getSettings();
  settings.presenceUrl = url;
  await writeJson(dataFile('settings.json'), settings);
  await updatePresence();
  return { url, presence: presenceState };
});

ipcMain.handle('presence:status:get', async () => updatePresence());

ipcMain.handle('profile:create', async (_event, input) => {
  const profiles = await getProfiles();
  const name = String(input?.name || '').trim().slice(0, 32);
  if (!name) throw new Error('Bitte gib einen Instanznamen ein.');
  const slug = cleanSlug(name);
  if (profiles.some((profile) => profile.slug === slug)) throw new Error('Eine Instanz mit diesem Namen existiert bereits.');
  const manifest = await fetchMinecraftManifest();
  const validVersion = manifest.versions.some((entry) => entry.id === input.gameVersion);
  if (!validVersion) throw new Error('Bitte wähle eine gültige Minecraft-Version aus.');
  const loader = input.loader === 'fabric' ? 'fabric' : 'vanilla';
  const profile = {
    id: `${slug}-${Date.now().toString(36)}`,
    slug,
    name,
    gameVersion: input.gameVersion,
    loader,
    preset: String(input.preset || 'Eigene Konfiguration').slice(0, 32),
    createdAt: Date.now()
  };
  profiles.push(profile);
  await writeJson(dataFile('profiles.json'), profiles);
  const settings = await getSettings();
  settings.selectedProfileId = profile.id;
  await writeJson(dataFile('settings.json'), settings);
  return { profiles, settings };
});

ipcMain.handle('profile:delete', async (_event, id) => {
  const profiles = await getProfiles();
  if (profiles.length <= 1) throw new Error('Mindestens eine Instanz muss erhalten bleiben.');
  const next = profiles.filter((profile) => profile.id !== id);
  if (next.length === profiles.length) return { profiles, settings: await getSettings() };
  await writeJson(dataFile('profiles.json'), next);
  const settings = await getSettings();
  if (settings.selectedProfileId === id) settings.selectedProfileId = next[0].id;
  await writeJson(dataFile('settings.json'), settings);
  // Die Spielstände und Dateien bleiben beim Entfernen einer Instanz erhalten.
  return { profiles: next, settings };
});

ipcMain.handle('profile:select', async (_event, id) => {
  const profiles = await getProfiles();
  if (!profiles.some((profile) => profile.id === id)) throw new Error('Instanz nicht gefunden.');
  const settings = await getSettings();
  settings.selectedProfileId = id;
  await writeJson(dataFile('settings.json'), settings);
  return settings;
});

ipcMain.handle('settings:save', async (_event, incoming) => {
  const settings = await getSettings();
  const ramInput = Number(incoming?.ramGb || settings.ramGb);
  const systemCap = Math.max(1, Math.floor((os.totalmem() / (1024 ** 3)) * 0.6));
  settings.ramGb = Math.min(Math.max(1, Math.round(ramInput)), Math.min(16, systemCap));
  settings.theme = ['dark', 'light', 'purple'].includes(incoming?.theme) ? incoming.theme : settings.theme;
  await writeJson(dataFile('settings.json'), settings);
  return settings;
});

ipcMain.handle('minecraft:launch', async (_event, profileId) => {
  if (runningLauncher) throw new Error('Minecraft wird bereits gestartet.');
  if (!microsoftAccount) throw new Error('Bitte melde dich zuerst mit deinem Microsoft-Konto an.');
  try {
    const auth = new MicrosoftAuth(mainWindow);
    const valid = await auth.validate(microsoftAccount);
    if (!valid) {
      microsoftAccount = await auth.refresh(microsoftAccount);
      await saveAccount(microsoftAccount);
    }
  } catch (error) {
    throw new Error(`Microsoft-Anmeldung ist abgelaufen. Bitte melde dich erneut an. (${error?.message || 'Token konnte nicht erneuert werden.'})`);
  }

  const profile = await getSelectedProfile(profileId);
  const settings = await getSettings();
  let loader = { loader: 'vanilla' };
  if (profile.loader === 'fabric') {
    sendEvent('status', `Fabric für Minecraft ${profile.gameVersion} wird vorbereitet …`);
    loader = { loader: 'fabric', version: await getFabricLoaderVersion(profile.gameVersion) };
  }

  const launcher = new Launcher({
    root: ROOT_NAME,
    account: microsoftAccount,
    profile: {
      slug: profile.slug,
      name: profile.name,
      minecraft: { version: profile.gameVersion, loader }
    },
    storage: 'isolated',
    cleaning: {
      enabled: false,
      ignored: ['mods/', 'resourcepacks/', 'shaderpacks/', 'config/', 'options.txt', 'saves/', 'screenshots/']
    },
    java: { install: 'auto' },
    memory: { min: 1024, max: settings.ramGb * 1024 },
    window: { width: 1280, height: 720, fullscreen: false }
  });

  const eventMap = [
    ['launch_compute_download', 'Prüfe Minecraft-Dateien …'],
    ['launch_install_loader', 'Installiere Mod-Loader …'],
    ['launch_check_java', 'Prüfe Java …'],
    ['launch_copy_assets', 'Bereite Spieldateien vor …'],
    ['launch_extract_natives', 'Entpacke Spieldateien …'],
    ['launch_patch_loader', 'Richte Fabric ein …'],
    ['launch_launch', 'Minecraft wird gestartet …']
  ];
  for (const [event, message] of eventMap) launcher.on(event, () => sendEvent('status', message));
  launcher.on('launch_download', (progress) => {
    const total = progress?.total?.size || 0;
    const downloaded = progress?.downloaded?.size || 0;
    const percent = total > 0 ? Math.min(100, Math.round(downloaded / total * 100)) : null;
    sendEvent('progress', 'Minecraft-Dateien werden heruntergeladen …', { percent });
  });
  launcher.on('download_progress', (progress) => sendEvent('status', `Lade ${progress?.filename || progress?.type || 'Datei'} …`));
  launcher.on('launch_data', (line) => {
    const text = String(line || '').trim();
    if (text) sendEvent('log', text.slice(0, 240));
  });
  launcher.on('launch_crash', (crash) => sendEvent('error', `Minecraft ist abgestürzt (Code ${crash?.exitCode ?? 'unbekannt'}).`));
  launcher.on('launch_close', (code) => {
    runningLauncher = false;
    sendEvent('closed', `Minecraft wurde beendet (Code ${code}).`);
  });

  runningLauncher = true;
  sendEvent('status', `${profile.name}: Minecraft wird vorbereitet …`);
  try {
    await launcher.launch();
    sendEvent('status', 'Minecraft wurde gestartet. Viel Spaß!');
    return { started: true };
  } catch (error) {
    runningLauncher = false;
    sendEvent('error', error?.message || 'Minecraft konnte nicht gestartet werden.');
    throw new Error(error?.message || 'Minecraft konnte nicht gestartet werden.');
  }
});

ipcMain.handle('content:search', async (_event, { query, profileId, contentType }) => {
  const profile = await getSelectedProfile(profileId);
  return searchModrinth(query, profile, contentType);
});

ipcMain.handle('content:install', async (_event, { projectId, profileId, contentType }) => {
  const profile = await getSelectedProfile(profileId);
  const config = getContentConfig(contentType);
  const version = await fetchModrinthVersion(projectId, profile, contentType);
  const installed = new Set();
  if (contentType === 'mod') {
    await downloadModVersion(version, profile, installed);
  } else {
    const file = (version.files || []).find((item) => item.primary) || version.files?.[0];
    await downloadContentFile(file, profile, contentType, installed);
  }
  sendEvent('status', `${installed.size} ${config.label}-Datei(en) hinzugefügt.`);
  return { installed: [...installed] };
});

ipcMain.handle('content:list', async (_event, { profileId, contentType }) => {
  const profile = await getSelectedProfile(profileId);
  const dir = contentPath(profile, contentType);
  await fs.mkdir(dir, { recursive: true });
  const files = await fs.readdir(dir, { withFileTypes: true });
  const allowed = getContentConfig(contentType).extensions;
  const result = [];
  for (const entry of files) {
    if (!entry.isFile() || !allowed.includes(path.extname(entry.name).toLowerCase())) continue;
    const info = await fs.stat(path.join(dir, entry.name));
    result.push({ filename: entry.name, size: info.size });
  }
  return result.sort((a, b) => a.filename.localeCompare(b.filename));
});

ipcMain.handle('content:remove', async (_event, { filename, profileId, contentType }) => {
  const profile = await getSelectedProfile(profileId);
  const safe = safeContentFilename(filename, contentType);
  await fs.rm(path.join(contentPath(profile, contentType), safe), { force: true });
  return true;
});

ipcMain.handle('content:upload', async (_event, { profileId, contentType }) => {
  const profile = await getSelectedProfile(profileId);
  const config = getContentConfig(contentType);
  const result = await dialog.showOpenDialog(mainWindow, {
    title: `${config.label}-Datei auswählen`,
    properties: ['openFile'],
    filters: [{ name: config.label, extensions: config.extensions.map((item) => item.slice(1)) }]
  });
  if (result.canceled || !result.filePaths?.[0]) return { canceled: true };
  const source = result.filePaths[0];
  const stat = await fs.stat(source);
  if (stat.size > MAX_UPLOAD_BYTES) throw new Error('Die Datei ist größer als 500 MB.');
  const filename = safeContentFilename(path.basename(source), contentType);
  const targetDir = contentPath(profile, contentType);
  await fs.mkdir(targetDir, { recursive: true });
  const target = path.join(targetDir, filename);
  try {
    await fs.access(target);
    throw new Error('Eine Datei mit diesem Namen ist bereits vorhanden.');
  } catch (error) {
    if (error?.message === 'Eine Datei mit diesem Namen ist bereits vorhanden.') throw error;
  }
  await fs.copyFile(source, target);
  return { canceled: false, filename, size: stat.size };
});

ipcMain.handle('folder:open', async (_event, profileId) => {
  const profile = await getSelectedProfile(profileId);
  const dir = instancePath(profile);
  await fs.mkdir(dir, { recursive: true });
  const result = await shell.openPath(dir);
  if (result) throw new Error(result);
  return true;
});

ipcMain.handle('update:install', async () => {
  if (!app.isPackaged) throw new Error('Updates funktionieren erst in der installierten Hypex-Version.');
  autoUpdater.quitAndInstall(false, true);
  return true;
});


ipcMain.handle('app:open-external', async (_event, rawUrl) => {
  const url = new URL(String(rawUrl || ''));
  if (url.protocol !== 'https:' || url.hostname !== 'www.minecraft.net') throw new Error('Nur die offizielle Minecraft-Webseite ist erlaubt.');
  await shell.openExternal(url.toString());
  return true;
});
