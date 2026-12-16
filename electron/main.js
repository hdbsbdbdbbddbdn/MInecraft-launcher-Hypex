import { app, BrowserWindow, ipcMain, safeStorage, shell } from 'electron';
import { Launcher, MicrosoftAuth } from 'eml-lib';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_NAME = 'HypexLauncher';
const MODRINTH_API = 'https://api.modrinth.com/v2';
const MODRINTH_UA = 'HypexLauncher/0.1.0 (desktop launcher)';
let mainWindow;
let microsoftAccount = null;
let runningLauncher = false;
let activeLauncher = null;

const defaultSettings = {
  theme: 'dark',
  ramGb: 4,
  selectedProfileId: 'pvp-fabric'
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

function cleanSlug(value) {
  const slug = String(value || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  if (!slug) throw new Error('Bitte gib einen gültigen Profilnamen ein.');
  return slug;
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
  if (!profile) throw new Error('Es ist noch kein Profil vorhanden.');
  return profile;
}

function instancePath(profile) {
  // EML-Lib legt Profile unter dem Launcher-Root mit dem jeweiligen Slug ab.
  return path.join(os.homedir(), `.${ROOT_NAME}`, profile.slug);
}

function modsPath(profile) {
  return path.join(instancePath(profile), 'mods');
}

function safeFilename(filename) {
  const base = path.basename(String(filename || ''));
  if (!base || base !== filename || base.includes('..') || !base.toLowerCase().endsWith('.jar')) {
    throw new Error('Ungültiger Mod-Dateiname.');
  }
  return base;
}

async function getFabricLoaderVersion(gameVersion) {
  const list = await fetchJson(`https://meta.fabricmc.net/v2/versions/loader/${encodeURIComponent(gameVersion)}`);
  const stable = list.find((entry) => entry.loader?.stable) || list[0];
  if (!stable?.loader?.version) throw new Error(`Für Minecraft ${gameVersion} wurde keine Fabric-Version gefunden.`);
  return stable.loader.version;
}

async function fetchModrinthVersion(projectId, gameVersion) {
  const params = new URLSearchParams({
    game_versions: JSON.stringify([gameVersion]),
    loaders: JSON.stringify(['fabric'])
  });
  const versions = await fetchJson(`${MODRINTH_API}/project/${encodeURIComponent(projectId)}/version?${params}`);
  if (!Array.isArray(versions) || !versions.length) {
    throw new Error(`Keine Fabric-Version für Minecraft ${gameVersion} gefunden.`);
  }
  return versions[0];
}

async function downloadModFile(version, profile, installed, depth = 0) {
  if (depth > 8) return;
  for (const dependency of (version.dependencies || [])) {
    if (dependency.dependency_type !== 'required') continue;
    let depVersion = null;
    if (dependency.version_id) {
      depVersion = await fetchJson(`${MODRINTH_API}/version/${encodeURIComponent(dependency.version_id)}`);
    } else if (dependency.project_id) {
      depVersion = await fetchModrinthVersion(dependency.project_id, profile.gameVersion);
    }
    if (depVersion) await downloadModFile(depVersion, profile, installed, depth + 1);
  }

  const file = (version.files || []).find((item) => item.primary) || version.files?.[0];
  if (!file?.url || !file?.filename) return;
  const fileName = safeFilename(file.filename);
  if (installed.has(fileName)) return;
  const downloadUrl = new URL(file.url);
  if (downloadUrl.protocol !== 'https:' || downloadUrl.hostname !== 'cdn.modrinth.com') {
    throw new Error('Mod-Datei hat eine unerwartete Download-Adresse.');
  }
  const response = await fetch(downloadUrl);
  if (!response.ok) throw new Error(`Mod-Download fehlgeschlagen (${response.status}).`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const targetDir = modsPath(profile);
  await fs.mkdir(targetDir, { recursive: true });
  await fs.writeFile(path.join(targetDir, fileName), bytes);
  installed.add(fileName);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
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

app.whenReady().then(async () => {
  await loadStoredAccount();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.handle('app:init', async () => {
  const [profiles, settings] = await Promise.all([getProfiles(), getSettings()]);
  return {
    profiles,
    settings,
    account: microsoftAccount ? { name: microsoftAccount.name || 'Microsoft-Konto', uuid: microsoftAccount.uuid || null } : null,
    minecraftRoot: path.join(os.homedir(), `.${ROOT_NAME}`)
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
    return { name: account.name || 'Minecraft-Spieler', uuid: account.uuid || null };
  } catch (error) {
    throw new Error(error?.message || 'Microsoft-Anmeldung wurde abgebrochen oder ist fehlgeschlagen.');
  }
});

ipcMain.handle('account:logout', async () => {
  microsoftAccount = null;
  await fs.rm(dataFile('account.bin'), { force: true });
  return true;
});

ipcMain.handle('profile:create', async (_event, input) => {
  const profiles = await getProfiles();
  const name = String(input?.name || '').trim().slice(0, 32);
  if (!name) throw new Error('Bitte gib einen Profilnamen ein.');
  const slug = cleanSlug(name);
  if (profiles.some((profile) => profile.slug === slug)) throw new Error('Ein Profil mit diesem Namen existiert bereits.');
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
  if (profiles.length <= 1) throw new Error('Mindestens ein Profil muss erhalten bleiben.');
  const next = profiles.filter((profile) => profile.id !== id);
  if (next.length === profiles.length) return { profiles, settings: await getSettings() };
  await writeJson(dataFile('profiles.json'), next);
  const settings = await getSettings();
  if (settings.selectedProfileId === id) settings.selectedProfileId = next[0].id;
  await writeJson(dataFile('settings.json'), settings);
  // Die Instanzdateien werden absichtlich nicht automatisch gelöscht.
  return { profiles: next, settings };
});

ipcMain.handle('profile:select', async (_event, id) => {
  const profiles = await getProfiles();
  if (!profiles.some((profile) => profile.id === id)) throw new Error('Profil nicht gefunden.');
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

  // Refresh expired Microsoft/Xbox/Minecraft tokens using the EML auth helper.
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
      minecraft: {
        version: profile.gameVersion,
        loader
      }
    },
    storage: 'isolated',
    cleaning: {
      enabled: false,
      ignored: ['mods/', 'config/', 'options.txt', 'saves/', 'screenshots/']
    },
    java: { install: 'auto' },
    memory: {
      min: 1024,
      max: settings.ramGb * 1024
    },
    window: {
      width: 1280,
      height: 720,
      fullscreen: false
    }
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
  launcher.on('download_progress', (progress) => {
    sendEvent('status', `Lade ${progress?.filename || progress?.type || 'Datei'} …`);
  });
  launcher.on('launch_data', (line) => {
    const text = String(line || '').trim();
    if (text) sendEvent('log', text.slice(0, 240));
  });
  launcher.on('launch_crash', (crash) => {
    sendEvent('error', `Minecraft ist abgestürzt (Code ${crash?.exitCode ?? 'unbekannt'}).`);
  });
  launcher.on('launch_close', (code) => {
    runningLauncher = false;
    activeLauncher = null;
    sendEvent('closed', `Minecraft wurde beendet (Code ${code}).`);
  });

  runningLauncher = true;
  activeLauncher = launcher;
  sendEvent('status', `${profile.name}: Minecraft wird vorbereitet …`);
  try {
    await launcher.launch();
    sendEvent('status', 'Minecraft wurde gestartet. Viel Spaß!');
    return { started: true };
  } catch (error) {
    runningLauncher = false;
    activeLauncher = null;
    sendEvent('error', error?.message || 'Minecraft konnte nicht gestartet werden.');
    throw new Error(error?.message || 'Minecraft konnte nicht gestartet werden.');
  }
});

ipcMain.handle('modrinth:search', async (_event, { query, profileId }) => {
  const profile = await getSelectedProfile(profileId);
  if (profile.loader !== 'fabric') throw new Error('Modrinth-Suche für Fabric-Mods funktioniert nur mit einem Fabric-Profil.');
  const facets = [['project_type:mod'], ['categories:fabric'], [`versions:${profile.gameVersion}`]];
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
    categories: hit.categories || []
  }));
});

ipcMain.handle('modrinth:install', async (_event, { projectId, profileId }) => {
  const profile = await getSelectedProfile(profileId);
  if (profile.loader !== 'fabric') throw new Error('Bitte wähle zuerst ein Fabric-Profil aus.');
  const version = await fetchModrinthVersion(projectId, profile.gameVersion);
  const installed = new Set();
  await downloadModFile(version, profile, installed);
  sendEvent('status', `${installed.size} Mod-Datei(en) installiert.`);
  return { installed: [...installed] };
});

ipcMain.handle('mods:list', async (_event, profileId) => {
  const profile = await getSelectedProfile(profileId);
  const dir = modsPath(profile);
  await fs.mkdir(dir, { recursive: true });
  const files = await fs.readdir(dir, { withFileTypes: true });
  const mods = [];
  for (const entry of files) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.jar')) continue;
    const info = await fs.stat(path.join(dir, entry.name));
    mods.push({ filename: entry.name, size: info.size });
  }
  return mods.sort((a, b) => a.filename.localeCompare(b.filename));
});

ipcMain.handle('mods:remove', async (_event, { filename, profileId }) => {
  const profile = await getSelectedProfile(profileId);
  const safe = safeFilename(filename);
  await fs.rm(path.join(modsPath(profile), safe), { force: true });
  return true;
});

ipcMain.handle('folder:open', async (_event, profileId) => {
  const profile = await getSelectedProfile(profileId);
  const dir = instancePath(profile);
  await fs.mkdir(dir, { recursive: true });
  const result = await shell.openPath(dir);
  if (result) throw new Error(result);
  return true;
});
