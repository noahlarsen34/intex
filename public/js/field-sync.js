(() => {
  const draftsApi = window.fieldEntryDrafts;
  if (!draftsApi) return;

  const card = document.querySelector(".field-connection-card");
  const syncButton = card?.querySelector(".sync-button");
  const banner = document.querySelector("[data-field-connectivity]");
  const labels = [...document.querySelectorAll(".connection-label, [data-connection-label]")];
  const details = [...document.querySelectorAll(".connection-detail, [data-connection-detail]")];
  const pendingCount = document.querySelector("[data-pending-draft-count]");
  const lastSyncLabel = document.querySelector("[data-last-sync-check]");
  const LAST_SYNC_KEY = "srca-field-last-successful-sync-v1";
  const RETRY_KEY = "srca-field-sync-retry-until-v1";
  let connectionState = "checking";
  let syncing = false;
  let retryAfter = 0;
  let toastTimer = 0;

  try { retryAfter = Number(localStorage.getItem(RETRY_KEY)) || 0; } catch (_error) { /* Retry scheduling is best-effort. */ }

  if (card) document.body.classList.add("field-has-connection-card");
  // Returns toast.
  const getToast = () => {
    let toast = document.querySelector(".toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.className = "toast";
      toast.setAttribute("role", "status");
      document.body.append(toast);
    }
    return toast;
  };
  // Shows toast.
  const showToast = message => {
    const toast = getToast();
    toast.textContent = message;
    toast.classList.add("show");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("show"), 4500);
  };
  // Refreshes draft details.
  const refreshDraftDetails = async () => {
    if (pendingCount) pendingCount.textContent = String(draftsApi.readDrafts().length);
    if (!lastSyncLabel) return;
    let legacyValue = null;
    try { legacyValue = localStorage.getItem(LAST_SYNC_KEY); } catch (_error) { /* Storage may be unavailable. */ }
    let value = await draftsApi.getLastSuccessfulSync().catch(() => null);
    if (!value && legacyValue) {
      value = legacyValue;
      draftsApi.setLastSuccessfulSync(value).catch(() => {});
    }
    const date = value ? new Date(value) : null;
    lastSyncLabel.textContent = date && !Number.isNaN(date.getTime())
      ? date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
      : "Not synced yet";
  };
  // Sets connection.
  const setConnection = (state, detail) => {
    connectionState = state;
    const label = state === "online" ? "Online"
      : state === "offline" ? "Offline"
        : state === "unavailable" ? "Server unavailable" : "Checking connection";
    labels.forEach(element => { element.textContent = label; });
    details.forEach(element => { element.textContent = detail; });
    if (card) {
      card.classList.toggle("offline", state === "offline");
      card.classList.toggle("unavailable", state === "unavailable");
      if (syncButton) syncButton.disabled = state !== "online" || syncing;
    }
    if (banner) banner.dataset.state = state;
    window.dispatchEvent(new CustomEvent("field:connection", { detail: { state } }));
  };
  // Handles probe connection.
  const probeConnection = async () => {
    if (!navigator.onLine) {
      setConnection("offline", "Drafts stay saved on this device.");
      return false;
    }

    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 7000);
    try {
      const response = await fetch(`/health/ready?fieldcheck=${Date.now()}`, {
        method: "GET",
        cache: "no-store",
        credentials: "same-origin",
        headers: { Accept: "application/json" },
        signal: controller.signal
      });
      if (!response.ok) {
        setConnection("unavailable", "Network is up, but the sync server or database is unavailable.");
        return false;
      }
      setConnection("online", "Connected. Completed drafts sync automatically.");
      return true;
    } catch (_error) {
      setConnection(navigator.onLine ? "unavailable" : "offline",
        navigator.onLine ? "Can’t reach the sync server. Drafts remain on this device." : "Drafts stay saved on this device.");
      return false;
    } finally {
      window.clearTimeout(timeout);
    }
  };
  // Parses api response.
  const parseApiResponse = async response => {
    if (response.redirected || !response.headers.get("content-type")?.includes("application/json")) {
      throw new Error("Your sign-in may have expired. Reconnect and sign in again; drafts remain on this device.");
    }
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || "The server could not save this entry yet.");
    return body;
  };
  // Updates local draft.
  const updateLocalDraft = async (id, update) => {
    const drafts = draftsApi.readDrafts();
    const index = drafts.findIndex(draft => draft.id === id);
    if (index < 0) return;
    Object.assign(drafts[index], update);
    await draftsApi.writeDrafts(drafts, { schedule: false });
  };
  // Submits entry.
  const submitEntry = async draft => {
    const submissionId = draftsApi.ensureSubmissionId(draft);
    await updateLocalDraft(draft.id, { submissionId, syncState: "uploading", syncError: "" });
    const hasPhoto = Boolean(draft.hasPhoto);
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
        hasPhoto,
        consentGiven: Boolean(draft.consentGiven),
        consentName: draft.consentName,
        consentDate: draft.consentDate,
        consentIsMinor: draft.consentIsMinor,
        guardianName: draft.guardianName
      })
    });
    const saved = await parseApiResponse(response);

    if (hasPhoto && !saved.deleted) {
      if (!saved.mediaId) throw new Error("The entry was saved, but its photo consent record is missing. It will retry safely.");
      const localPhoto = await draftsApi.getPhoto(draft.id);
      if (!localPhoto?.blob) throw new Error("The entry was saved, but its photo is missing from this device. The draft was kept.");
      const photoResponse = await fetch(`/field/api/entries/${encodeURIComponent(submissionId)}/photo`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "image/jpeg", Accept: "application/json" },
        body: localPhoto.blob
      });
      await parseApiResponse(photoResponse);
    }

    const remaining = draftsApi.readDrafts().filter(item => item.id !== draft.id);
    await draftsApi.writeDrafts(remaining, { schedule: false });
    if (window.indexedDB) {
      try { await draftsApi.removePhoto(draft.id); } catch (_error) { /* The database entry is accepted; this only leaves an orphaned local photo. */ }
    }
    return saved.entryId;
  };
  // Synchronizes pending drafts.
  const syncPendingDrafts = async ({ manual = false } = {}) => {
    if (syncing || connectionState !== "online") return;
    if (Date.now() < retryAfter && !manual) return;
    if (manual && retryAfter) {
      retryAfter = 0;
      try { localStorage.removeItem(RETRY_KEY); } catch (_error) { /* Manual retry takes precedence. */ }
    }

    let readyDrafts;
    try { readyDrafts = await draftsApi.getUploadableDrafts(); }
    catch (_error) {
      if (manual) showToast("Draft storage could not be read. Your saved drafts were left untouched.");
      return;
    }
    if (!readyDrafts.length) {
      if (!draftsApi.readDrafts().length) {
        retryAfter = 0;
        try { localStorage.removeItem(RETRY_KEY); } catch (_error) { /* The queue is already empty. */ }
      }
      if (manual) {
        const incompleteCount = draftsApi.readDrafts().length;
        showToast(incompleteCount
          ? "No complete drafts are ready. Incomplete drafts stay on this device."
          : "No drafts are waiting to sync.");
      }
      return;
    }

    syncing = true;
    if (syncButton) {
      syncButton.disabled = true;
      syncButton.classList.add("syncing");
      syncButton.innerHTML = '<span aria-hidden="true">↻</span> Syncing';
    }
    let completed = 0;
    let failed = "";
    try {
      for (const draft of readyDrafts) {
        try {
          await submitEntry(draft);
          completed += 1;
        } catch (error) {
          failed = error.message || "Sync paused. Your draft remains saved on this device.";
          await updateLocalDraft(draft.id, { syncState: "error", syncError: failed });
          if (!navigator.onLine) break;
        }
      }
    } finally {
      syncing = false;
      if (syncButton) {
        syncButton.classList.remove("syncing");
        syncButton.innerHTML = '<span aria-hidden="true">↻</span> Sync now';
        syncButton.disabled = connectionState !== "online";
      }
      refreshDraftDetails();
    }

    if (completed) {
      const syncedAt = new Date().toISOString();
      try { localStorage.setItem(LAST_SYNC_KEY, syncedAt); } catch (_error) { /* The queue still syncs without the timestamp. */ }
      await draftsApi.setLastSuccessfulSync(syncedAt).catch(() => {});
      refreshDraftDetails();
      const notice = failed
        ? `${completed} ${completed === 1 ? "entry was" : "entries were"} synced. Another draft remains saved and will retry.`
        : `${completed} ${completed === 1 ? "entry was" : "entries were"} synced to the review queue.`;
      if (failed) {
        retryAfter = Date.now() + 30000;
        try { localStorage.setItem(RETRY_KEY, String(retryAfter)); } catch (_error) { /* Retry still works while this page stays open. */ }
      } else {
        retryAfter = 0;
        try { localStorage.removeItem(RETRY_KEY); } catch (_error) { /* Queue completed successfully. */ }
      }
      try { sessionStorage.setItem("srca-field-sync-notice-v1", notice); } catch (_error) { showToast(notice); }
      if (document.querySelector("[data-field-report-form]")) {
        window.location.assign("/field/entries");
      } else if (location.pathname === "/field/offline-entries.html") {
        window.location.assign("/field/entries");
      } else {
        window.setTimeout(() => window.location.reload(), 900);
      }
    } else if (failed) {
      retryAfter = Date.now() + 15000;
      try { localStorage.setItem(RETRY_KEY, String(retryAfter)); } catch (_error) { /* Retry still works while this page stays open. */ }
      showToast(`${failed} Your draft remains on this device.`);
    }
  };
  // Checks and sync.
  const checkAndSync = async () => {
    const ready = await probeConnection();
    if (ready) await syncPendingDrafts();
  };

  if (syncButton) syncButton.addEventListener("click", () => syncPendingDrafts({ manual: true }));
  navigator.serviceWorker?.addEventListener("message", async event => {
    if (event.data?.type === "FIELD_SYNC_COMPLETED") {
      await draftsApi.refreshDraftMirror();
      refreshDraftDetails();
      showToast("An entry was synced to the review queue.");
      if (location.pathname !== "/field/new-entry") window.location.reload();
    } else if (event.data?.type === "FIELD_SYNC_NEEDS_SIGN_IN") {
      showToast("Sign in again to finish syncing your saved entry.");
    } else if (event.data?.type === "FIELD_SYNC_BLOCKED") {
      showToast(event.data.message || "A saved entry needs attention. It remains on this device.");
    }
  });
  window.addEventListener("online", checkAndSync);
  window.addEventListener("offline", () => setConnection("offline", "Drafts stay saved on this device."));
  window.addEventListener("field-drafts-changed", () => {
    refreshDraftDetails();
    if (connectionState === "online") window.setTimeout(() => syncPendingDrafts(), 0);
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) checkAndSync();
  });

  refreshDraftDetails();
  try {
    const notice = sessionStorage.getItem("srca-field-sync-notice-v1");
    if (notice) {
      sessionStorage.removeItem("srca-field-sync-notice-v1");
      showToast(notice);
    }
  } catch (_error) { /* Status feedback is optional when session storage is unavailable. */ }
  draftsApi.ready.then(() => {
    refreshDraftDetails();
    checkAndSync();
  });
  window.setInterval(checkAndSync, 60000);
})();
