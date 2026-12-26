#!/usr/bin/env node
"use strict";

/**
 * Site integrity check for the published bible-study tree.
 * Zero dependencies: Node.js built-in modules only.
 *
 *   node tools/check.js
 *
 * Exits 0 when JSON parses, referenced files exist, HTML links resolve,
 * same-page and local #fragment targets exist, bible/assets files are referenced,
 * and published Matthew / Romans / Hebrews episodes match their hubs.
 */

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const SITE_PREFIX = "/bible-study";
const SITE_ORIGIN = "https://shea-nelson.github.io/bible-study";
const SKIP_DIRS = new Set([".git", "node_modules"]);
const LOCAL_EXT = /\.(?:pdf|png|jpe?g|gif|svg|webp|ico|css|js|mjs|json|html|webmanifest|md|txt|woff2?|ttf|map)(?:[?#].*)?$/i;
const SERIES = [
  {
    book: "Matthew",
    prefix: "matthew",
    listFile: "bible/data/episodes.json",
    hubHtml: "bible/index.html",
    pdfPrefix: "Matthew-Ep",
  },
  {
    book: "Romans",
    prefix: "romans",
    listFile: "bible/data/romans-episodes.json",
    hubHtml: "bible/romans/index.html",
    pdfPrefix: "Romans-Ep",
  },
  {
    book: "Hebrews",
    prefix: "hebrews",
    listFile: "bible/data/hebrews-episodes.json",
    hubHtml: "bible/hebrews/index.html",
    pdfPrefix: "Hebrews-Ep",
  },
];

const errors = [];
const stats = {
  jsonFiles: 0,
  htmlPages: 0,
  htmlRefs: 0,
  htmlFragments: 0,
  jsonRefs: 0,
  bibleAssets: 0,
  episodes: { Matthew: 0, Romans: 0, Hebrews: 0 },
};

const pageIdCache = new Map();
const TEXT_EXT = /\.(?:html|css|js|mjs|json|md|txt|webmanifest|svg)$/i;

function rel(abs) {
  return path.relative(ROOT, abs).split(path.sep).join("/") || ".";
}

function addError(file, message) {
  errors.push({ file: file || ".", message });
}

function walk(dir, files) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (err) {
    addError(rel(dir), "cannot read directory: " + err.message);
    return files;
  }
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(abs, files);
    else if (entry.isFile()) files.push(abs);
  }
  return files;
}

function decodeEntities(value) {
  return String(value)
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function stripQueryHash(ref) {
  const hashIndex = ref.indexOf("#");
  const queryIndex = ref.indexOf("?");
  let cut = ref.length;
  if (hashIndex !== -1) cut = Math.min(cut, hashIndex);
  if (queryIndex !== -1) cut = Math.min(cut, queryIndex);
  return {
    pathPart: ref.slice(0, cut),
    hash: hashIndex === -1 ? "" : ref.slice(hashIndex + 1).split("?")[0],
  };
}

function isExternal(ref) {
  return /^(?:https?:|mailto:|tel:|javascript:|data:|blob:)/i.test(ref);
}

function isSiteUrl(ref) {
  return (
    ref === SITE_ORIGIN ||
    ref === SITE_ORIGIN + "/" ||
    ref.startsWith(SITE_ORIGIN + "/") ||
    ref.startsWith(SITE_ORIGIN + "?") ||
    ref.startsWith(SITE_ORIGIN + "#")
  );
}

function insideRoot(abs) {
  const resolved = path.resolve(abs);
  return resolved === ROOT || resolved.startsWith(ROOT + path.sep);
}

function fileExists(abs) {
  try {
    return fs.statSync(abs).isFile();
  } catch {
    return false;
  }
}

function dirExists(abs) {
  try {
    return fs.statSync(abs).isDirectory();
  } catch {
    return false;
  }
}

function resolveOnDisk(abs) {
  if (!insideRoot(abs)) return { ok: false, reason: "path escapes the repository" };
  if (fileExists(abs)) return { ok: true, abs, kind: "file" };
  if (dirExists(abs)) {
    const index = path.join(abs, "index.html");
    if (fileExists(index)) return { ok: true, abs: index, kind: "dir" };
    return { ok: true, abs, kind: "dir" };
  }
  if (!path.extname(abs)) {
    const asHtml = abs + ".html";
    if (fileExists(asHtml)) return { ok: true, abs: asHtml, kind: "file" };
    const asIndex = path.join(abs, "index.html");
    if (fileExists(asIndex)) return { ok: true, abs: asIndex, kind: "dir" };
  }
  return { ok: false, reason: "missing file" };
}

function toRepoPath(ref, baseDir) {
  const trimmed = decodeEntities(ref).trim();
  if (!trimmed) return { skip: true };

  if (isSiteUrl(trimmed)) {
    const rest = trimmed.slice(SITE_ORIGIN.length) || "/";
    const { pathPart, hash } = stripQueryHash(rest);
    const sitePath = pathPart === "" || pathPart === "/" ? "/" : pathPart;
    const stripped = sitePath.replace(new RegExp("^" + SITE_PREFIX + "/?"), "");
    return { abs: path.join(ROOT, stripped), hash, original: trimmed };
  }

  if (isExternal(trimmed)) return { skip: true, external: true };

  const { pathPart, hash } = stripQueryHash(trimmed);
  if (!pathPart) return { hashOnly: true, hash, original: trimmed };

  if (pathPart.startsWith(SITE_PREFIX + "/") || pathPart === SITE_PREFIX) {
    const stripped = pathPart.replace(new RegExp("^" + SITE_PREFIX + "/?"), "");
    return { abs: path.join(ROOT, stripped), hash, original: trimmed };
  }

  if (pathPart.startsWith("/")) {
    return { abs: path.join(ROOT, pathPart), hash, original: trimmed };
  }

  return { abs: path.resolve(baseDir, pathPart), hash, original: trimmed };
}

function decodeFragment(hash) {
  const raw = String(hash || "").replace(/^#/, "").trim();
  if (!raw) return "";
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function collectHtmlIds(html) {
  const ids = new Set();
  const idRe = /\sid\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
  let match;
  while ((match = idRe.exec(html))) {
    const id = decodeEntities(match[1] ?? match[2] ?? match[3] ?? "").trim();
    if (id) ids.add(id);
  }
  const nameRe = /<a\b[^>]*\sname\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
  while ((match = nameRe.exec(html))) {
    const name = decodeEntities(match[1] ?? match[2] ?? match[3] ?? "").trim();
    if (name) ids.add(name);
  }
  return ids;
}

function addLiteralJsIds(js, ids) {
  const patterns = [
    /\.id\s*=\s*["']([^"']+)["']/g,
    /\bid\s*:\s*["']([^"']+)["']/g,
    /setAttribute\(\s*["']id["']\s*,\s*["']([^"']+)["']\s*\)/g,
  ];
  for (const re of patterns) {
    let match;
    while ((match = re.exec(js))) {
      if (match[1]) ids.add(match[1]);
    }
  }
}

function addStudyJsonIds(html, ids) {
  const study = /data-study\s*=\s*["']([^"']+)["']/.exec(html);
  if (!study) return;
  const jsonAbs = path.join(ROOT, "bible", "data", study[1] + ".json");
  if (!fileExists(jsonAbs)) return;
  let data;
  try {
    data = JSON.parse(fs.readFileSync(jsonAbs, "utf8"));
  } catch {
    return;
  }
  const addSid = (sid) => {
    if (!sid) return;
    ids.add(String(sid));
    ids.add(String(sid) + "-h");
  };
  if (Array.isArray(data.nav)) {
    for (const item of data.nav) {
      if (Array.isArray(item)) addSid(item[0]);
    }
  }
  if (data.sections && typeof data.sections === "object") {
    for (const sid of Object.keys(data.sections)) addSid(sid);
  }
  if (data.factbook && data.factbook.length) addSid("factbook");
  ids.add("map-title");
}

function pageIds(htmlAbs) {
  if (pageIdCache.has(htmlAbs)) return pageIdCache.get(htmlAbs);
  let html = "";
  try {
    html = fs.readFileSync(htmlAbs, "utf8");
  } catch {
    const empty = new Set();
    pageIdCache.set(htmlAbs, empty);
    return empty;
  }
  const ids = collectHtmlIds(html);
  addStudyJsonIds(html, ids);
  const srcRe = /<script\b[^>]*\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
  let match;
  const baseDir = path.dirname(htmlAbs);
  while ((match = srcRe.exec(html))) {
    const src = (match[1] ?? match[2] ?? match[3] ?? "").trim();
    if (!src || isExternal(src) || src.startsWith("#")) continue;
    const mapped = toRepoPath(src, baseDir);
    if (!mapped.abs || !fileExists(mapped.abs) || !/\.m?js$/i.test(mapped.abs)) continue;
    try {
      addLiteralJsIds(fs.readFileSync(mapped.abs, "utf8"), ids);
    } catch {
      /* ignore unreadable script; missing files are reported by the link check */
    }
  }
  pageIdCache.set(htmlAbs, ids);
  return ids;
}

function checkFragment(sourceFile, hash, targetAbs) {
  const id = decodeFragment(hash);
  if (!id) return;
  if (!String(targetAbs).endsWith(".html")) return;
  stats.htmlFragments += 1;
  if (!pageIds(targetAbs).has(id)) {
    addError(sourceFile, "link #" + id + " -> missing id on " + rel(targetAbs));
  }
}

function checkRef(sourceFile, ref, baseDir, kind) {
  const mapped = toRepoPath(ref, baseDir);
  if (mapped.skip) return;
  if (mapped.hashOnly) {
    const sourceAbs = path.join(ROOT, sourceFile);
    if (sourceAbs.endsWith(".html")) checkFragment(sourceFile, mapped.hash, sourceAbs);
    return;
  }
  const found = resolveOnDisk(mapped.abs);
  if (!found.ok) {
    addError(sourceFile, (kind ? kind + " " : "") + mapped.original + " -> " + found.reason + " (" + rel(mapped.abs) + ")");
    return;
  }
  if (mapped.hash && String(found.abs).endsWith(".html")) {
    checkFragment(sourceFile, mapped.hash, found.abs);
  }
}

function looksLikeLocalRef(value) {
  if (typeof value !== "string") return false;
  const s = value.trim();
  if (!s || s.length > 400) return false;
  if (isSiteUrl(s)) return true;
  if (isExternal(s)) return false;
  if (s.startsWith("#") || s.startsWith("?")) return false;
  if (s.startsWith("/") || s.startsWith("./") || s.startsWith("../") || s.startsWith("assets/")) return true;
  if (LOCAL_EXT.test(s) && !/\s/.test(s)) return true;
  if (/^(?:matthew|romans|hebrews)(?:-\d+)?\/$/.test(s)) return true;
  if (s === "../" || s === "./") return true;
  return false;
}

function jsonBaseDir(jsonRel) {
  const episode = jsonRel.match(/^bible\/data\/((?:matthew|romans|hebrews)-\d+)\.json$/);
  if (episode) return path.join(ROOT, "bible", episode[1]);
  if (
    jsonRel === "bible/data/episodes.json" ||
    jsonRel === "bible/data/romans-episodes.json" ||
    jsonRel === "bible/data/hebrews-episodes.json" ||
    jsonRel === "bible/data/series.json" ||
    jsonRel === "bible/data/factbook.json"
  ) {
    return path.join(ROOT, "bible");
  }
  if (jsonRel === "manifest.webmanifest") return ROOT;
  return path.join(ROOT, path.dirname(jsonRel));
}

function walkJson(value, jsonRel, keyPath, baseDir) {
  if (Array.isArray(value)) {
    value.forEach((item, i) => walkJson(item, jsonRel, keyPath + "[" + i + "]", baseDir));
    return;
  }
  if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      walkJson(child, jsonRel, keyPath ? keyPath + "." + key : key, baseDir);
    }
    return;
  }
  if (typeof value !== "string") return;

  const key = keyPath.split(".").pop().replace(/\[\d+\]$/, "");
  const candidate = value.trim();

  const siteUrls = candidate.match(/https:\/\/shea-nelson\.github\.io\/bible-study\/[^\s)"']+/g) || [];
  for (const url of siteUrls) {
    stats.jsonRefs += 1;
    checkRef(jsonRel, url.replace(/[.,;]+$/, ""), baseDir, keyPath);
  }

  if (key === "file" && /\.pdf$/i.test(candidate) && !candidate.includes("/") && !candidate.includes("\\")) {
    stats.jsonRefs += 1;
    checkRef(jsonRel, candidate, path.join(ROOT, "bible", "assets"), keyPath);
    return;
  }

  if (!looksLikeLocalRef(candidate)) return;
  if (isSiteUrl(candidate)) return;
  stats.jsonRefs += 1;
  checkRef(jsonRel, candidate, baseDir, keyPath);
}

function parseJsonFile(abs) {
  const jsonRel = rel(abs);
  let text;
  try {
    text = fs.readFileSync(abs, "utf8");
  } catch (err) {
    addError(jsonRel, "cannot read file: " + err.message);
    return null;
  }
  try {
    const data = JSON.parse(text);
    stats.jsonFiles += 1;
    walkJson(data, jsonRel, "", jsonBaseDir(jsonRel));
    return data;
  } catch (err) {
    addError(jsonRel, "JSON parse error: " + err.message);
    return null;
  }
}

function extractHtmlRefs(html) {
  const refs = [];
  const attrRe =
    /\s(?:href|src|poster|action|data-root|data-base)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
  let match;
  while ((match = attrRe.exec(html))) {
    refs.push(match[1] ?? match[2] ?? match[3] ?? "");
  }

  const srcsetRe = /\ssrcset\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  while ((match = srcsetRe.exec(html))) {
    const raw = match[1] ?? match[2] ?? "";
    for (const part of raw.split(",")) {
      const url = part.trim().split(/\s+/)[0];
      if (url) refs.push(url);
    }
  }

  const refreshRe = /<meta\b[^>]*http-equiv\s*=\s*(?:"refresh"|'refresh')[^>]*>/gi;
  while ((match = refreshRe.exec(html))) {
    const tag = match[0];
    const urlMatch = /url\s*=\s*([^;]+)$/i.exec(tag.replace(/["']/g, "").replace(/\/?>$/, "").trim()) ||
      /url\s*=\s*['"]?([^"'>\s]+)/i.exec(tag);
    if (urlMatch) refs.push(urlMatch[1].trim());
  }

  return refs;
}

function checkHtmlFile(abs) {
  const htmlRel = rel(abs);
  let html;
  try {
    html = fs.readFileSync(abs, "utf8");
  } catch (err) {
    addError(htmlRel, "cannot read file: " + err.message);
    return;
  }
  stats.htmlPages += 1;
  const baseDir = path.dirname(abs);
  const seen = new Set();
  for (const ref of extractHtmlRefs(html)) {
    const key = ref.trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    stats.htmlRefs += 1;
    checkRef(htmlRel, key, baseDir, "link");
  }
}

function checkCssFile(abs) {
  const cssRel = rel(abs);
  let css;
  try {
    css = fs.readFileSync(abs, "utf8");
  } catch (err) {
    addError(cssRel, "cannot read file: " + err.message);
    return;
  }
  const urlRe = /url\(\s*(['"]?)([^'")]+)\1\s*\)/gi;
  let match;
  const baseDir = path.dirname(abs);
  while ((match = urlRe.exec(css))) {
    const ref = match[2].trim();
    if (!ref || ref.startsWith("#") || /^data:/i.test(ref)) continue;
    stats.htmlRefs += 1;
    checkRef(cssRel, ref, baseDir, "css url");
  }
}

function listEpisodeDirs(prefix) {
  const bibleDir = path.join(ROOT, "bible");
  return fs
    .readdirSync(bibleDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && new RegExp("^" + prefix + "-\\d+$").test(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => Number(a.split("-")[1]) - Number(b.split("-")[1]));
}

function listEpisodeJson(prefix) {
  const dataDir = path.join(ROOT, "bible", "data");
  return fs
    .readdirSync(dataDir)
    .filter((name) => new RegExp("^" + prefix + "-\\d+\\.json$").test(name))
    .map((name) => name.replace(/\.json$/, ""))
    .sort((a, b) => Number(a.split("-")[1]) - Number(b.split("-")[1]));
}

function listEpisodePdfs(pdfPrefix) {
  const assetsDir = path.join(ROOT, "bible", "assets");
  return fs.readdirSync(assetsDir).filter((name) => name.startsWith(pdfPrefix) && name.endsWith(".pdf"));
}

function readJsonSafe(jsonRel) {
  const abs = path.join(ROOT, jsonRel);
  if (!fileExists(abs)) {
    addError(jsonRel, "missing JSON file");
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(abs, "utf8"));
  } catch (err) {
    addError(jsonRel, "JSON parse error: " + err.message);
    return null;
  }
}

function checkSeries() {
  const series = readJsonSafe("bible/data/series.json");
  if (!series || !Array.isArray(series.series)) {
    addError("bible/data/series.json", "expected a series array");
    return;
  }

  const expected = new Map(SERIES.map((s) => [s.book, s]));
  const seen = new Set();
  for (const entry of series.series) {
    const title = entry && entry.title;
    if (!title || !expected.has(title)) {
      addError("bible/data/series.json", "unexpected series entry: " + JSON.stringify(entry));
      continue;
    }
    seen.add(title);
    const spec = expected.get(title);
    const dataName = spec.listFile.replace(/^bible\/data\//, "").replace(/\.json$/, "");
    if (entry.data !== dataName) {
      addError(
        "bible/data/series.json",
        title + " data is " + JSON.stringify(entry.data) + ", expected " + JSON.stringify(dataName)
      );
    }
    const href = entry.href == null ? "" : String(entry.href);
    const expectedHref = spec.prefix === "matthew" ? "./" : spec.prefix + "/";
    if (href !== expectedHref) {
      addError(
        "bible/data/series.json",
        title + " href is " + JSON.stringify(href) + ", expected " + JSON.stringify(expectedHref)
      );
    }
    if (href) checkRef("bible/data/series.json", href, path.join(ROOT, "bible"), title + " hub");
    if (!fileExists(path.join(ROOT, spec.hubHtml))) {
      addError(spec.hubHtml, "missing hub page for " + title);
    }
  }
  for (const spec of SERIES) {
    if (!seen.has(spec.book)) {
      addError("bible/data/series.json", "missing series entry for " + spec.book);
    }
  }
}

function checkEpisodes() {
  let publishedTotal = 0;

  for (const spec of SERIES) {
    const list = readJsonSafe(spec.listFile);
    if (!list || !Array.isArray(list.episodes)) {
      addError(spec.listFile, "expected an episodes array");
      continue;
    }

    if (!fileExists(path.join(ROOT, spec.hubHtml))) {
      addError(spec.hubHtml, "missing hub page");
    } else {
      const hubHtml = fs.readFileSync(path.join(ROOT, spec.hubHtml), "utf8");
      if (spec.prefix === "matthew") {
        if (!/src=["']hub\.js["']/.test(hubHtml) && !/src=["']\.\/hub\.js["']/.test(hubHtml)) {
          addError(spec.hubHtml, "Matthew hub should load hub.js");
        }
      } else {
        const seriesAttr = 'data-series="' + spec.prefix + '-episodes"';
        if (!hubHtml.includes(seriesAttr)) {
          addError(spec.hubHtml, "hub is missing " + seriesAttr);
        }
      }
    }

    const published = list.episodes.filter((ep) => ep && ep.page);
    const readyCount = published.length;
    const nonBonus = list.episodes.filter((ep) => ep && !ep.bonus).length;
    stats.episodes[spec.book] = readyCount;
    publishedTotal += readyCount;

    const dirs = listEpisodeDirs(spec.prefix);
    const jsonIds = listEpisodeJson(spec.prefix);
    const pdfs = listEpisodePdfs(spec.pdfPrefix);

    if (readyCount !== dirs.length) {
      addError(
        spec.listFile,
        spec.book +
          " hub ready count is " +
          readyCount +
          " but found " +
          dirs.length +
          " episode HTML folders"
      );
    }
    if (readyCount !== jsonIds.length) {
      addError(
        spec.listFile,
        spec.book +
          " hub ready count is " +
          readyCount +
          " but found " +
          jsonIds.length +
          " episode JSON files"
      );
    }
    if (readyCount !== pdfs.length) {
      addError(
        spec.listFile,
        spec.book + " hub ready count is " + readyCount + " but found " + pdfs.length + " PDFs"
      );
    }

    // hub.js reports "N of M study pages", where N is episodes with a page and M is non-bonus entries.
    const hubReady = readyCount;
    const hubOf = nonBonus;
    if (hubReady !== dirs.length || hubReady !== jsonIds.length || hubReady !== pdfs.length) {
      addError(
        spec.hubHtml,
        spec.book +
          " reported hub count " +
          hubReady +
          " of " +
          hubOf +
          " does not match files (html " +
          dirs.length +
          ", json " +
          jsonIds.length +
          ", pdf " +
          pdfs.length +
          ")"
      );
    }

    const listedIds = new Set();
    const listedPdfs = new Set();

    for (const ep of published) {
      const page = String(ep.page).replace(/\/$/, "");
      listedIds.add(page);

      if (!new RegExp("^" + spec.prefix + "-\\d+$").test(page)) {
        addError(spec.listFile, spec.book + " episode " + ep.ep + " has unexpected page " + JSON.stringify(ep.page));
      }

      const htmlRel = "bible/" + page + "/index.html";
      const jsonRel = "bible/data/" + page + ".json";
      const htmlAbs = path.join(ROOT, htmlRel);
      const jsonAbs = path.join(ROOT, jsonRel);

      if (!fileExists(htmlAbs)) addError(spec.listFile, spec.book + " episode " + ep.ep + " missing " + htmlRel);
      if (!fileExists(jsonAbs)) addError(spec.listFile, spec.book + " episode " + ep.ep + " missing " + jsonRel);

      if (!ep.pdf) {
        addError(spec.listFile, spec.book + " episode " + ep.ep + " is published without a pdf path");
      } else {
        const pdfRel = "bible/" + String(ep.pdf).replace(/^\.\//, "");
        listedPdfs.add(path.basename(pdfRel));
        if (!fileExists(path.join(ROOT, pdfRel))) {
          addError(spec.listFile, spec.book + " episode " + ep.ep + " missing PDF " + ep.pdf);
        }
      }

      if (fileExists(htmlAbs)) {
        const html = fs.readFileSync(htmlAbs, "utf8");
        const study = /data-study\s*=\s*["']([^"']+)["']/.exec(html);
        if (!study) addError(htmlRel, "missing data-study attribute");
        else if (study[1] !== page) {
          addError(htmlRel, "data-study is " + JSON.stringify(study[1]) + ", expected " + JSON.stringify(page));
        }
      }

      if (fileExists(jsonAbs)) {
        let data;
        try {
          data = JSON.parse(fs.readFileSync(jsonAbs, "utf8"));
        } catch (err) {
          addError(jsonRel, "JSON parse error: " + err.message);
          data = null;
        }
        if (data) {
          if (data.id !== page) {
            addError(jsonRel, "id is " + JSON.stringify(data.id) + ", expected " + JSON.stringify(page));
          }
          const pdf = data.pdf || {};
          if (ep.pdf && pdf.file && path.basename(ep.pdf) !== pdf.file) {
            addError(
              jsonRel,
              "pdf.file " + JSON.stringify(pdf.file) + " does not match hub list " + JSON.stringify(ep.pdf)
            );
          }
          if (!pdf.href) addError(jsonRel, "missing pdf.href");
        }
      }
    }

    for (const dir of dirs) {
      if (!listedIds.has(dir)) {
        addError("bible/" + dir + "/index.html", "episode page is not listed as published in " + spec.listFile);
      }
    }
    for (const id of jsonIds) {
      if (!listedIds.has(id)) {
        addError("bible/data/" + id + ".json", "episode JSON is not listed as published in " + spec.listFile);
      }
    }
    for (const pdf of pdfs) {
      if (!listedPdfs.has(pdf)) {
        addError("bible/assets/" + pdf, "PDF is not referenced by a published episode in " + spec.listFile);
      }
    }
  }

  stats.publishedTotal = publishedTotal;
}

function checkUnusedBibleAssets(files) {
  const assetsDir = path.join(ROOT, "bible", "assets");
  let names;
  try {
    names = fs.readdirSync(assetsDir).filter((name) => fileExists(path.join(assetsDir, name)));
  } catch (err) {
    addError("bible/assets", "cannot read directory: " + err.message);
    return;
  }
  stats.bibleAssets = names.length;
  const referenced = new Set();
  for (const abs of files) {
    if (!TEXT_EXT.test(abs) && !abs.endsWith(".webmanifest")) continue;
    if (path.dirname(abs) === assetsDir) continue;
    let text;
    try {
      text = fs.readFileSync(abs, "utf8");
    } catch {
      continue;
    }
    for (const name of names) {
      if (!referenced.has(name) && text.includes(name)) referenced.add(name);
    }
  }
  for (const name of names) {
    if (!referenced.has(name)) {
      addError("bible/assets/" + name, "unreferenced file in bible/assets/");
    }
  }
}

function main() {
  const files = walk(ROOT, []);
  const jsonFiles = files.filter((abs) => abs.endsWith(".json") || abs.endsWith(".webmanifest"));
  const htmlFiles = files.filter((abs) => abs.endsWith(".html"));
  const cssFiles = files.filter((abs) => abs.endsWith(".css"));

  for (const abs of jsonFiles) parseJsonFile(abs);
  for (const abs of htmlFiles) checkHtmlFile(abs);
  for (const abs of cssFiles) checkCssFile(abs);

  checkSeries();
  checkEpisodes();
  checkUnusedBibleAssets(files);

  if (errors.length) {
    const byFile = new Map();
    for (const err of errors) {
      if (!byFile.has(err.file)) byFile.set(err.file, []);
      byFile.get(err.file).push(err.message);
    }
    for (const file of [...byFile.keys()].sort()) {
      for (const message of byFile.get(file)) {
        console.error(file + ": " + message);
      }
    }
    console.error("Site integrity check failed: " + errors.length + " error" + (errors.length === 1 ? "" : "s"));
    process.exit(1);
  }

  const episodeBits = SERIES.map((s) => s.book + " " + stats.episodes[s.book]).join(", ");
  console.log("Site integrity check passed.");
  console.log("JSON files: " + stats.jsonFiles + " parsed");
  console.log("HTML pages: " + stats.htmlPages + " crawled");
  console.log("HTML fragments: " + stats.htmlFragments + " checked");
  console.log("Bible assets: " + stats.bibleAssets + " referenced");
  console.log("Published episodes: " + stats.publishedTotal + " (" + episodeBits + ")");
  console.log("Errors: 0");
}

main();
