const CACHE_PREFIX = "srca-field-";
const SHELL_CACHE = `${CACHE_PREFIX}shell-v23`;
const STATIC_CACHE = `${CACHE_PREFIX}static-v24`;
const FIELD_SYNC_TAG = "field-entry-sync";
importScripts("/js/field-entry-store.js");
const OFFLINE_URL = "/field/offline.html";
const OFFLINE_ENTRIES_URL = "/field/offline-entries.html";
const FIELD_HOME_URL = "/field/";
const FIELD_HOME_CACHE_KEY = new URL(FIELD_HOME_URL, self.location.origin).href;
const FIELD_ENTRIES_URL = "/field/entries";
const FIELD_ENTRIES_CACHE_KEY = new URL(FIELD_ENTRIES_URL, self.location.origin).href;
const OFFLINE_FORM_CACHE_KEY = new URL("/field/__offline-new-entry__", self.location.origin).href;
const OFFLINE_FORM_ASSETS = [
  "/css/site.css",
  "/css/field-home.css",
  "/css/field-report.css",
  "/js/field-drafts.js",
  "/js/field-entry-store.js",
  "/js/field-report.js",
  "/js/field-sync.js",
  "/js/register-field-sw.js",
  "/images/brand/logo-full@2x.png"
];

const STATIC_ASSETS = new Set([
  "/css/site.css",
  "/css/field-home.css",
  "/css/field-report.css",
  "/css/field-projects.css",
  "/js/site.js",
  "/js/field-drafts.js",
  "/js/field-entry-store.js",
  "/js/field-report.js",
  "/js/field-sync.js",
  "/js/register-field-sw.js",
  "/manifest.webmanifest",
  "/images/brand/logo-full@2x.png",
  "/images/brand/app-icon-180.png",
  "/images/brand/app-icon-192.png",
  "/images/brand/app-icon-512.png"
]);

self.addEventListener("install", event => {
  event.waitUntil(
    Promise.all([
      caches.open(SHELL_CACHE).then(cache => cache.addAll([
        OFFLINE_URL, OFFLINE_ENTRIES_URL, "/js/field-entry-store.js", "/js/field-drafts.js", "/js/field-sync.js",
        "/js/register-field-sw.js"
      ])),
      caches.open(STATIC_CACHE).then(cache => cache.addAll([
        "/css/site.css", "/css/field-home.css", "/css/field-report.css", "/images/brand/logo-full@2x.png"
      ]))
    ])
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys();
    await Promise.all(cacheNames
      .filter(name => name.startsWith(CACHE_PREFIX) && ![SHELL_CACHE, STATIC_CACHE].includes(name))
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});
// Handles notify field clients.
const notifyFieldClients = async message => {
  const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  clients.forEach(client => client.postMessage(message));
};
// Submits queued draft.
const submitQueuedDraft = async draft => {
  const submissionId = draft.submissionId || draft.id;
  const response = await fetch("/field/api/entries", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      submissionId,
      userId: draft.userId,
      project: draft.project,
      entryType: draft.entryType,
      entryDate: draft.entryDate,
      gpsLat: draft.gpsLat,
      gpsLong: draft.gpsLong,
      gpsAccuracyM: draft.gpsAccuracyM,
      gpsCapturedAt: draft.gpsCapturedAt,
      peopleServed: draft.peopleServed,
      employeesCount: draft.employeesCount,
      hoursWorked: draft.hoursWorked,
      monthlyRevenue: draft.monthlyRevenue,
      fieldNote: draft.fieldNote,
      hasPhoto: Boolean(draft.hasPhoto),
      consentGiven: Boolean(draft.consentGiven),
      consentName: draft.consentName,
      consentDate: draft.consentDate,
      consentIsMinor: draft.consentIsMinor,
      guardianName: draft.guardianName
    })
  });

  if (response.status >= 500) throw new Error("Field entry server is unavailable.");
  if (response.redirected || !response.headers.get("content-type")?.includes("application/json")) {
    await notifyFieldClients({ type: "FIELD_SYNC_NEEDS_SIGN_IN" });
    return false;
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    await notifyFieldClients({ type: "FIELD_SYNC_BLOCKED", message: result.error || "A saved entry needs attention." });
    return false;
  }

  if (draft.hasPhoto && !result.deleted) {
    if (!result.mediaId) {
      await notifyFieldClients({ type: "FIELD_SYNC_BLOCKED", message: "An entry was saved, but its photo record is missing." });
      return false;
    }
    const photo = await self.fieldEntryStore.readPhoto(draft.id);
    if (!photo?.blob) {
      await notifyFieldClients({ type: "FIELD_SYNC_BLOCKED", message: "An entry was saved, but its saved photo could not be found." });
      return false;
    }
    const photoResponse = await fetch(`/field/api/entries/${encodeURIComponent(submissionId)}/photo`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "image/jpeg", Accept: "application/json" },
      body: photo.blob
    });
    if (photoResponse.status >= 500) throw new Error("Field photo server is unavailable.");
    if (photoResponse.redirected || !photoResponse.headers.get("content-type")?.includes("application/json")) {
      await notifyFieldClients({ type: "FIELD_SYNC_NEEDS_SIGN_IN" });
      return false;
    }
    const photoResult = await photoResponse.json().catch(() => ({}));
    if (!photoResponse.ok) {
      await notifyFieldClients({ type: "FIELD_SYNC_BLOCKED", message: photoResult.error || "A saved photo needs attention." });
      return false;
    }
  }

  await self.fieldEntryStore.completeQueueItem(draft.id, new Date().toISOString());
  await notifyFieldClients({ type: "FIELD_SYNC_COMPLETED", submissionId, entryId: result.entryId });
  return true;
};

self.addEventListener("sync", event => {
  if (event.tag !== FIELD_SYNC_TAG) return;
  event.waitUntil((async () => {
    const uploadableDrafts = await self.fieldEntryStore.getUploadableDrafts();
    for (const draft of uploadableDrafts) {
      await submitQueuedDraft(draft);
    }
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // The saved-drafts page is the offline Entries view, not the Field Home page.
  if (request.mode === "navigate" && url.pathname === OFFLINE_ENTRIES_URL) {
    event.respondWith((async () => {
      const draftsPage = await caches.match(OFFLINE_ENTRIES_URL);
      if (draftsPage) return draftsPage;
      return fetch(request);
    })());
    return;
  }

  if (request.mode === "navigate" && (url.pathname === "/field" || url.pathname.startsWith("/field/"))) {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if ((url.pathname === "/field" || url.pathname === FIELD_HOME_URL)
          && response.ok
          && ["/field", FIELD_HOME_URL].includes(new URL(response.url).pathname)
          && response.headers.get("content-type")?.includes("text/html")) {
          const cache = await caches.open(SHELL_CACHE);
          await cache.put(FIELD_HOME_CACHE_KEY, response.clone());
        }
        if (url.pathname === FIELD_ENTRIES_URL
          && response.ok
          && new URL(response.url).pathname === FIELD_ENTRIES_URL
          && response.headers.get("content-type")?.includes("text/html")) {
          const cache = await caches.open(SHELL_CACHE);
          await cache.put(FIELD_ENTRIES_CACHE_KEY, response.clone());
        }
        if (url.pathname === "/field/new-entry" && response.ok
          && new URL(response.url).pathname === "/field/new-entry"
          && response.headers.get("content-type")?.includes("text/html")) {
          const cache = await caches.open(STATIC_CACHE);
          await cache.put(OFFLINE_FORM_CACHE_KEY, response.clone());
        }
        if (url.pathname.startsWith("/field/")
          && ![OFFLINE_URL, OFFLINE_ENTRIES_URL].includes(url.pathname)
          && response.ok
          && new URL(response.url).pathname === url.pathname
          && response.headers.get("content-type")?.includes("text/html")) {
          const cache = await caches.open(SHELL_CACHE);
          await cache.put(request, response.clone());
        }
        return response;
      } catch (_error) {
        if (url.pathname === "/field" || url.pathname === FIELD_HOME_URL) {
          const homePage = await caches.match(FIELD_HOME_CACHE_KEY);
          if (homePage) return homePage;
        }
        if (url.pathname === "/field/entries") {
          const entriesPage = await caches.match(FIELD_ENTRIES_CACHE_KEY);
          if (entriesPage) return entriesPage;
          const draftsPage = await caches.match(OFFLINE_ENTRIES_URL);
          if (draftsPage) return draftsPage;
        }
        if (url.pathname === "/field/new-entry") {
          const savedForm = await caches.match(OFFLINE_FORM_CACHE_KEY);
          if (savedForm) return savedForm;
        }
        const savedPage = await caches.match(request);
        if (savedPage) return savedPage;
        const offlinePage = await caches.match(OFFLINE_URL);
        return offlinePage || new Response("You are offline. Reconnect to open the field app.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" }
        });
      }
    })());
    return;
  }

  if (!STATIC_ASSETS.has(url.pathname)) return;
  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) return cached;

    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(STATIC_CACHE);
      await cache.put(request, response.clone());
    }
    return response;
  })());
});

self.addEventListener("message", event => {
  if (event.data?.type === "CACHE_FIELD_APP_PAGES") {
    event.waitUntil((async () => {
      const pages = [FIELD_HOME_URL, FIELD_ENTRIES_URL, "/field/projects"];
      await Promise.all(pages.map(async path => {
        try {
          const response = await fetch(path, { credentials: "same-origin", cache: "no-store" });
          const responsePath = new URL(response.url).pathname;
          const expectedPaths = path === FIELD_HOME_URL ? ["/field", FIELD_HOME_URL] : [path];
          if (response.ok && expectedPaths.includes(responsePath)
            && response.headers.get("content-type")?.includes("text/html")) {
            const cache = await caches.open(SHELL_CACHE);
            const cacheKey = path === FIELD_HOME_URL
              ? FIELD_HOME_CACHE_KEY
              : new URL(path, self.location.origin).href;
            await cache.put(cacheKey, response);
          }
        } catch (_error) { /* Keep the last saved field pages available offline. */ }
      }));
    })());
    return;
  }
  if (event.data?.type !== "CACHE_NEW_ENTRY_SHELL") return;
  event.waitUntil((async () => {
    const cache = await caches.open(STATIC_CACHE);
    if (await cache.match(OFFLINE_FORM_CACHE_KEY)) return;

    const response = await fetch("/field/new-entry", { credentials: "same-origin", cache: "no-store" });
    if (response.ok && new URL(response.url).pathname === "/field/new-entry"
      && response.headers.get("content-type")?.includes("text/html")) {
      await cache.put(OFFLINE_FORM_CACHE_KEY, response);
    }
    await Promise.all(OFFLINE_FORM_ASSETS.map(async asset => {
      if (await cache.match(asset)) return;
      try {
        const assetResponse = await fetch(asset, { cache: "no-store" });
        if (assetResponse.ok) await cache.put(asset, assetResponse);
      } catch (_error) { /* Keep the cached form shell even if an optional asset is unavailable. */ }
    }));
  })());
});
