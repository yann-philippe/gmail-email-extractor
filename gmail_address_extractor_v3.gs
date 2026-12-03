// ============================================================
// GMAIL ADDRESS EXTRACTOR v3.1 — FLOWIM STUDIO
// - Scan headers (From/To/CC/BCC) + body des messages
// - Toutes les boites : inbox, sent, spam, trash, drafts, all
// - Déduplication intelligente avec préférence au nom le plus complet
// - Sauvegarde dans le sheet toutes les SAVE_EVERY batches
// ============================================================

const CONFIG = {
  SHEET_NAME: "Email Addresses",
  BATCH_SIZE: 25,            // Threads traités par batch
  SAVE_EVERY: 5,             // Sauvegarde dans le sheet toutes les N batches
  MAX_THREADS: 100000,
  RESUME_KEY: "gae_offset",
  DONE_KEY: "gae_done",
  FOLDER_KEY: "gae_folder",

  // Toutes les boites à scanner dans l'ordre
  FOLDERS: [
    "in:inbox",
    "in:sent",
    "in:drafts",
    "in:spam",
    "in:trash",
    "in:all",      // Catchall : archives, labels custom, etc.
  ],
};

// Regex email robuste pour le body
const EMAIL_REGEX = /[\w.+\-']+@[\w.\-]+\.[a-zA-Z]{2,}/g;

// Regex pour "Nom <email>" dans le body (signatures, forwards, etc.)
const NAMED_EMAIL_REGEX = /([A-ZÀ-Ü][a-zà-ü]+(?:\s[A-ZÀ-Ü][a-zà-ü]+){1,4})\s*[<\(]?([\w.+\-']+@[\w.\-]+\.[a-zA-Z]{2,})[>\)]?/g;

// ============================================================
// POINT D'ENTRÉE - lancer extractAllAddresses()
// ============================================================
function extractAllAddresses() {
  const props = PropertiesService.getScriptProperties();

  if (props.getProperty(CONFIG.DONE_KEY) === "true") {
    Logger.log("✅ Extraction terminée. Lancez resetExtraction() pour recommencer.");
    return;
  }

  const ss = getOrCreateSpreadsheet();
  const sheet = getOrCreateSheet(ss);

  // Charge la map email -> {name, count} existante
  const emailMap = loadExistingEmailMap(sheet);

  let folderIndex = parseInt(props.getProperty(CONFIG.FOLDER_KEY) || "0");
  let offset = parseInt(props.getProperty(CONFIG.RESUME_KEY) || "0");
  let batchCount = 0;

  Logger.log(`Reprise — Dossier: ${CONFIG.FOLDERS[folderIndex]} | Offset: ${offset}`);

  while (folderIndex < CONFIG.FOLDERS.length) {
    const query = CONFIG.FOLDERS[folderIndex];
    let threads;

    try {
      threads = GmailApp.search(query, offset, CONFIG.BATCH_SIZE);
    } catch(e) {
      Logger.log("Erreur search: " + e);
      break;
    }

    if (!threads || threads.length === 0) {
      // Dossier terminé — sauvegarde avant de passer au suivant
      Logger.log(`✓ Dossier terminé: ${query}`);
      saveProgress(sheet, emailMap);
      folderIndex++;
      offset = 0;
      batchCount = 0;
      props.setProperty(CONFIG.FOLDER_KEY, folderIndex.toString());
      props.setProperty(CONFIG.RESUME_KEY, "0");

      if (folderIndex >= CONFIG.FOLDERS.length) {
        finalizeSheet(sheet, emailMap);
        props.setProperty(CONFIG.DONE_KEY, "true");
        removeTriggers();
        Logger.log("✅ EXTRACTION COMPLÈTE !");
        return;
      }
      continue;
    }

    for (const thread of threads) {
      try {
        const messages = thread.getMessages();
        for (const msg of messages) {
          // --- HEADERS ---
          extractFromHeaders(msg, emailMap);
          // --- BODY ---
          extractFromBody(msg, emailMap);
        }
      } catch(e) {
        Logger.log("Erreur thread: " + e);
      }
    }

    offset += threads.length;
    batchCount++;
    props.setProperty(CONFIG.RESUME_KEY, offset.toString());
    Logger.log(`[${CONFIG.FOLDERS[folderIndex]}] Offset: ${offset} | Adresses uniques: ${emailMap.size}`);

    // Sauvegarde périodique toutes les SAVE_EVERY batches
    if (batchCount % CONFIG.SAVE_EVERY === 0) {
      saveProgress(sheet, emailMap);
    }

    if (isNearTimeout()) {
      Logger.log("⏱ Timeout proche — sauvegarde et relance.");
      saveProgress(sheet, emailMap);
      scheduleResume();
      return;
    }
  }
}

// ============================================================
// EXTRACTION HEADERS
// ============================================================
function extractFromHeaders(msg, emailMap) {
  const fields = {
    From: msg.getFrom(),
    To:   msg.getTo(),
    CC:   msg.getCc(),
    BCC:  msg.getBcc(),
  };

  for (const [, raw] of Object.entries(fields)) {
    if (!raw) continue;
    const parsed = parseAddressString(raw);
    for (const { email, name } of parsed) {
      mergeIntoMap(emailMap, email, name);
    }
  }
}

// ============================================================
// EXTRACTION BODY (texte brut + HTML)
// ============================================================
function extractFromBody(msg, emailMap) {
  let body = "";
  try {
    body = msg.getPlainBody() || "";
  } catch(e) {}

  // Cherche d'abord "Nom <email>" dans les signatures / forwards
  let match;
  NAMED_EMAIL_REGEX.lastIndex = 0;
  while ((match = NAMED_EMAIL_REGEX.exec(body)) !== null) {
    const name = match[1].trim();
    const email = match[2].trim().toLowerCase();
    if (isValidEmail(email)) {
      mergeIntoMap(emailMap, email, name);
    }
  }

  // Cherche ensuite tous les emails restants sans nom
  EMAIL_REGEX.lastIndex = 0;
  while ((match = EMAIL_REGEX.exec(body)) !== null) {
    const email = match[0].trim().toLowerCase();
    if (isValidEmail(email) && !isSystemEmail(email)) {
      mergeIntoMap(emailMap, email, "");
    }
  }
}

// ============================================================
// PARSING "Nom <email>" ou "email" depuis un header
// ============================================================
function parseAddressString(raw) {
  const results = [];
  // Split sur virgule hors guillemets
  const parts = raw.match(/(?:[^,"<>]+(?:<[^>]*>)?)+/g) || [raw];

  for (let part of parts) {
    part = part.trim();
    if (!part) continue;

    // Format: "Nom Prénom" <email> ou Nom Prénom <email>
    const m1 = part.match(/^"?([^"<@\n]{2,60}?)"?\s*<([^>]+)>\s*$/);
    if (m1) {
      const name = m1[1].trim().replace(/^"+|"+$/g, "").trim();
      const email = m1[2].trim().toLowerCase();
      if (isValidEmail(email)) { results.push({ name, email }); continue; }
    }

    // Format: email seul
    const m2 = part.match(/^([\w.+\-']+@[\w.\-]+\.[a-zA-Z]{2,})$/);
    if (m2) {
      results.push({ name: "", email: m2[1].toLowerCase() });
    }
  }
  return results;
}

// ============================================================
// MERGE DANS LA MAP — garde le nom le plus long/complet
// ============================================================
function mergeIntoMap(emailMap, email, name) {
  email = email.toLowerCase().trim();
  if (!email || !isValidEmail(email) || isSystemEmail(email)) return;

  name = cleanName(name);

  if (!emailMap.has(email)) {
    emailMap.set(email, { name, count: 1 });
  } else {
    const existing = emailMap.get(email);
    existing.count++;
    // Préfère le nom le plus long (plus informatif)
    if (name.length > existing.name.length) {
      existing.name = name;
    }
  }
}

// ============================================================
// UTILITAIRES
// ============================================================
function isValidEmail(str) {
  return /^[\w.+\-']+@[\w.\-]+\.[a-zA-Z]{2,}$/.test(str) && str.length < 100;
}

function isSystemEmail(email) {
  const systemPatterns = [
    /noreply/i, /no-reply/i, /donotreply/i, /mailer-daemon/i,
    /postmaster/i, /bounce/i, /notification/i, /automated/i,
    /@reply\./i, /@bounce\./i, /@return\./i,
  ];
  return systemPatterns.some(p => p.test(email));
}

function cleanName(name) {
  if (!name) return "";
  return name
    .replace(/[<>'"]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .substring(0, 80);
}

// ============================================================
// GESTION DU SPREADSHEET
// ============================================================
function getOrCreateSpreadsheet() {
  const files = DriveApp.getFilesByName("Gmail Contacts Export");
  if (files.hasNext()) return SpreadsheetApp.open(files.next());
  const ss = SpreadsheetApp.create("Gmail Contacts Export");
  Logger.log("Fichier créé : " + ss.getUrl());
  return ss;
}

function getOrCreateSheet(ss) {
  let sheet = ss.getSheetByName(CONFIG.SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(CONFIG.SHEET_NAME);
    writeHeaders(sheet);
  }
  return sheet;
}

function writeHeaders(sheet) {
  const headers = ["Email", "Name", "Occurrences", "Last Updated"];
  sheet.getRange(1, 1, 1, headers.length).setValues([headers])
    .setFontWeight("bold")
    .setBackground("#1a1a2e")
    .setFontColor("#ffffff");
  sheet.setFrozenRows(1);
}

// Charge la map depuis le sheet existant (reprise)
function loadExistingEmailMap(sheet) {
  const map = new Map();
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return map;
  const data = sheet.getRange(2, 1, lastRow - 1, 3).getValues();
  for (const row of data) {
    if (row[0]) {
      map.set(row[0].toString().toLowerCase(), {
        name: row[1] || "",
        count: parseInt(row[2]) || 1,
      });
    }
  }
  Logger.log(`${map.size} adresses chargées depuis le sheet.`);
  return map;
}

// Sauvegarde intermédiaire (écrase le sheet proprement)
function saveProgress(sheet, emailMap) {
  const rows = [];
  const now = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd HH:mm");
  for (const [email, { name, count }] of emailMap) {
    rows.push([email, name, count, now]);
  }
  if (rows.length === 0) return;

  // Efface l'ancien contenu (hors headers) et réécrit
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) sheet.getRange(2, 1, lastRow - 1, 4).clearContent();

  sheet.getRange(2, 1, rows.length, 4).setValues(rows);
  Logger.log(`💾 ${rows.length} adresses sauvegardées.`);
}

// Finalisation : tri par occurrences desc
function finalizeSheet(sheet, emailMap) {
  saveProgress(sheet, emailMap);
  const lastRow = sheet.getLastRow();
  if (lastRow > 2) {
    sheet.getRange(2, 1, lastRow - 1, 4).sort({ column: 3, ascending: false });
  }
  sheet.autoResizeColumns(1, 4);
  Logger.log("Sheet finalisé et trié.");
}

// ============================================================
// GESTION TIMEOUT & TRIGGERS
// ============================================================
const START_TIME = new Date().getTime();

function isNearTimeout() {
  return (new Date().getTime() - START_TIME) > 270000; // 4 min 30
}

function scheduleResume() {
  removeTriggers();
  ScriptApp.newTrigger("extractAllAddresses")
    .timeBased()
    .after(20000)
    .create();
}

function removeTriggers() {
  for (const t of ScriptApp.getProjectTriggers()) {
    if (t.getHandlerFunction() === "extractAllAddresses") {
      ScriptApp.deleteTrigger(t);
    }
  }
}

// ============================================================
// FONCTIONS UTILITAIRES À LANCER MANUELLEMENT
// ============================================================

// Remet tout à zéro (ne supprime pas le sheet)
function resetExtraction() {
  const props = PropertiesService.getScriptProperties();
  props.deleteProperty(CONFIG.RESUME_KEY);
  props.deleteProperty(CONFIG.DONE_KEY);
  props.deleteProperty(CONFIG.FOLDER_KEY);
  removeTriggers();
  Logger.log("✅ Reset effectué. Relancez extractAllAddresses().");
}

// Statut actuel
function checkStatus() {
  const props = PropertiesService.getScriptProperties();
  const folder = parseInt(props.getProperty(CONFIG.FOLDER_KEY) || "0");
  const offset = props.getProperty(CONFIG.RESUME_KEY) || "0";
  const done = props.getProperty(CONFIG.DONE_KEY) || "false";
  const folderName = CONFIG.FOLDERS[folder] || "terminé";
  Logger.log(`Dossier: ${folderName} | Offset: ${offset} | Terminé: ${done}`);
}

// Force une sauvegarde intermédiaire maintenant
function forceSave() {
  const ss = getOrCreateSpreadsheet();
  const sheet = getOrCreateSheet(ss);
  const emailMap = loadExistingEmailMap(sheet);
  saveProgress(sheet, emailMap);
}
