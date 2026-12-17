#!/usr/bin/env node
// Build the combined iOS + Android screenshot gallery.
//
// Reads the downloaded preview artifacts and latest-run metadata written by
// .github/workflows/mobile-preview.yml, copies screenshots and reports into
// the static site folder, and injects the manifest into the gallery template
// from docs/preview/combined/. No third-party packages are required.

import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const SCREENS = [
  {
    id: "welcome",
    title: "Welcome",
    description: "First launch: the welcome screen with Create an account and Sign in.",
  },
  {
    id: "signin",
    title: "Sign in",
    description: "The email sign-in form over the welcome hero.",
  },
  {
    id: "feed",
    title: "Feed",
    description: "Posts from the people you train with, inside the five-destination bar: Feed, Explore, Moments, Messages and Profile.",
  },
  {
    id: "explore",
    title: "Explore",
    description: "One place for people, places, clubs and crews, activities and coaching.",
  },
  {
    id: "explore-people",
    title: "People",
    description: "Members the server suggests, with a match score and the reasons behind it.",
  },
  {
    id: "explore-places",
    title: "Places",
    description: "Venues to train at. Map tiles depend on the platform map service; the venue list is live app data.",
  },
  {
    id: "explore-clubs",
    title: "Clubs & crews",
    description: "Clubs, crews and invitations, with the people who train together.",
  },
  {
    id: "explore-events",
    title: "Activities",
    description: "Sessions you can join, with capacity, open invites and attendance.",
  },
  {
    id: "explore-coaching",
    title: "Coaching",
    description: "Verified coaches, their services and prices.",
  },
  {
    id: "moments",
    title: "Moments",
    description: "Photo moments from sessions, captured from the middle of the bar.",
  },
  {
    id: "messages",
    title: "Messages",
    description: "Your inbox, message requests and group chats.",
  },
  {
    id: "profile",
    title: "Profile",
    description: "Your page and your counts, with the account index right under it.",
  },
  {
    id: "checkins",
    title: "Check-ins",
    description: "Check in at a venue and see where you have trained.",
  },
  {
    id: "account",
    title: "Account",
    description: "Sessions, data, notifications, consents and the sign-out control.",
  },
];

const PLATFORM_INFO = {
  ios: {
    label: "iOS",
    source: "iPhone Simulator · Debug build · test-only fixture API",
    metaArg: "ios-meta",
  },
  android: {
    label: "Android",
    source: "Android emulator · Debug build · TEST MODE sample data",
    metaArg: "android-meta",
  },
};

function parseArgs(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith("--")) {
      options[key] = next;
      i += 1;
    } else {
      options[key] = true;
    }
  }
  return options;
}

function readJson(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function copyIfExists(from, to) {
  if (!fs.existsSync(from)) return false;
  ensureDir(path.dirname(to));
  fs.copyFileSync(from, to);
  return true;
}

const options = parseArgs(process.argv.slice(2));
const downloadsDir = path.resolve(options.downloads || "_downloads");
const outDir = path.resolve(options.out || "_site");
const repo = String(options.repo || "FredTheFork/swolofitness");
const fallbackCommit = typeof options.commit === "string" ? options.commit : "";
const galleryUrl = String(options["gallery-url"] || "https://fredthefork.github.io/swolofitness/");
const templateDir = path.resolve("docs/preview/combined");

const REPORT_FILES = ["junit.xml", "maestro-console.log", "maestro.log", "fake-api.log"];

function platformStatus(meta, captured, expected) {
  if (!meta || (!meta.conclusion && !meta.available)) return "untested";
  if (meta.conclusion === "success" && meta.available) {
    return captured === expected ? "passed" : "partial";
  }
  return "failed";
}

function shotFor(meta, exists, conclusion) {
  const hasRun = Boolean(meta && (meta.conclusion || meta.available));
  if (!hasRun) {
    return {
      status: "untested",
      src: null,
      reason: (meta && meta.reason) || "No preview run has completed for this platform yet.",
    };
  }
  if (exists) {
    const runOk = meta.available && conclusion === "success";
    return {
      status: runOk ? "passed" : "captured",
      src: null, // filled in later with relative path
      reason: runOk ? null : `Screenshot captured, but the latest workflow run finished with "${conclusion || "no artifact"}".`,
    };
  }
  const reason = meta.available
    ? "This screen is missing from the latest preview artifact."
    : meta.reason || `The latest workflow run finished with "${conclusion || "no result"}" before this screen was captured.`;
  return { status: "failed", src: null, reason };
}

function buildPlatform(platformId) {
  const info = PLATFORM_INFO[platformId];
  const metaPath = options[info.metaArg] ? path.resolve(options[info.metaArg]) : null;
  const meta = metaPath ? readJson(metaPath, null) : null;
  const downloads = path.join(downloadsDir, platformId);
  const screensDir = path.join(downloads, "screens");
  const outScreens = path.join(outDir, "shots", platformId);
  ensureDir(outScreens);

  const shots = {};
  let captured = 0;
  for (const screen of SCREENS) {
    const from = path.join(screensDir, `${screen.id}.png`);
    const exists = fs.existsSync(from);
    const shot = shotFor(meta, exists, meta && meta.conclusion);
    if (exists) {
      const to = path.join(outScreens, `${screen.id}.png`);
      fs.copyFileSync(from, to);
      captured += 1;
      if (shot.status !== "untested") shot.src = `shots/${platformId}/${screen.id}.png`;
    }
    shots[screen.id] = shot;
  }

  // Keep logs and reports beside the screenshots in the artifact and the site.
  const reportsOut = path.join(outDir, "reports", platformId);
  ensureDir(reportsOut);
  for (const name of REPORT_FILES) {
    copyIfExists(path.join(downloads, name), path.join(reportsOut, name));
  }

  const status = platformStatus(meta, captured, SCREENS.length);
  const platform = {
    id: platformId,
    label: info.label,
    source: info.source,
    status,
    available: Boolean(meta && meta.available),
    run_id: meta && meta.run_id ? meta.run_id : null,
    run_number: meta && meta.run_number ? meta.run_number : null,
    run_url: meta && meta.run_url ? meta.run_url : null,
    head_sha: meta && meta.head_sha ? meta.head_sha : null,
    conclusion: meta && meta.conclusion ? meta.conclusion : null,
    created_at: meta && meta.created_at ? meta.created_at : null,
    reason: meta && meta.reason ? meta.reason : null,
    captured,
    expected: SCREENS.length,
  };
  return { platform, shots };
}

if (!fs.existsSync(templateDir)) {
  console.error(`Gallery template folder is missing: ${templateDir}`);
  process.exit(1);
}

ensureDir(outDir);
for (const name of ["styles.css", "app.js"]) {
  fs.copyFileSync(path.join(templateDir, name), path.join(outDir, name));
}

const ios = buildPlatform("ios");
const android = buildPlatform("android");

const commit = ios.platform.head_sha || android.platform.head_sha || fallbackCommit || "unknown";
const generatedAt = new Date().toISOString();
const screens = SCREENS.map((screen) => ({
  id: screen.id,
  title: screen.title,
  description: screen.description,
  shots: {
    ios: ios.shots[screen.id],
    android: android.shots[screen.id],
  },
}));

const manifest = {
  generated_at: generatedAt,
  repository: repo,
  commit,
  short_commit: commit === "unknown" ? "unknown" : commit.slice(0, 7),
  commit_url: commit === "unknown" ? `https://github.com/${repo}` : `https://github.com/${repo}/commit/${commit}`,
  gallery_url: galleryUrl,
  platforms: {
    ios: ios.platform,
    android: android.platform,
  },
  screens,
};

const template = fs.readFileSync(path.join(templateDir, "index.html"), "utf8");
const embedded = JSON.stringify(manifest, null, 2).replace(/</g, "\\u003c");
if (!template.includes("/*__SWOLO_PREVIEW_DATA__*/null")) {
  console.error("index.html template is missing the preview data placeholder.");
  process.exit(1);
}
const html = template.replace("/*__SWOLO_PREVIEW_DATA__*/null", embedded);
fs.writeFileSync(path.join(outDir, "index.html"), html, "utf8");
fs.writeFileSync(path.join(outDir, "preview-data.json"), JSON.stringify(manifest, null, 2) + "\n", "utf8");

console.log(`Built mobile preview into ${outDir}`);
console.log(`  commit: ${commit}`);
for (const platform of [ios.platform, android.platform]) {
  console.log(
    `  ${platform.label}: ${platform.captured}/${platform.expected} captured, status=${platform.status}, run=${platform.run_number || platform.run_id || "none"}, conclusion=${platform.conclusion || "none"}`
  );
}
