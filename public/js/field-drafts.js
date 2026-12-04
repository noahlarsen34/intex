(() => {
  const STORAGE_KEY = "srca-field-report-drafts-v1";
  const MEDIA_DB = "srca-field-entry-media-v1";
  const storage = window.fieldEntryStore;
  // Loads saved field drafts from browser storage and ignores malformed data.
  const readDrafts = () => {
    try {
      const drafts = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      return Array.isArray(drafts) ? drafts : [];
    } catch (_error) {
      return [];
    }
  };
  // Schedules the service worker to upload ready field drafts.
  const requestBackgroundSync = async () => {
    if (!("serviceWorker" in navigator) || !storage?.getUploadableDrafts) return false;
    try {
      const registration = await navigator.serviceWorker.ready;
      if (!registration.sync?.register || !(await storage.getUploadableDrafts()).length) return false;
      await registration.sync.register("field-entry-sync");
      return true;
    } catch (_error) {
      return false;
    }
  };
  // Migrates drafts into the current store and refreshes the legacy browser copy.
  const refreshDraftMirror = async () => {
    if (!storage) return false;
    const drafts = await storage.migrateLegacyDrafts(readDrafts());
    const previous = JSON.stringify(readDrafts());
    const current = JSON.stringify(drafts);
    if (previous !== current) {
      localStorage.setItem(STORAGE_KEY, current);
      window.dispatchEvent(new Event("field-drafts-changed"));
    }
    return previous !== current;
  };
  const ready = refreshDraftMirror().then(changed => {
    if (changed && location.pathname !== "/field/new-entry") window.location.reload();
    return changed;
  }).catch(error => {
    console.error("Field draft storage initialization failed:", error);
    return false;
  });
  // Writes drafts.
  const writeDrafts = async (drafts, { schedule = true } = {}) => {
    await ready;
    drafts.forEach(ensureSubmissionId);
    if (storage) await storage.replaceDrafts(drafts);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(drafts));
    window.dispatchEvent(new Event("field-drafts-changed"));
    if (schedule) await requestBackgroundSync();
  };
  // Creates a UUID for a new field entry.
  const makeId = () => {
    if (window.crypto?.randomUUID) return window.crypto.randomUUID();
    const bytes = new Uint8Array(16);
    if (window.crypto?.getRandomValues) window.crypto.getRandomValues(bytes);
    else for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = [...bytes].map(byte => byte.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  };
  // Checks whether a value uses the expected UUID format.
  const isUuid = value => /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value || "");
  // Adds a stable UUID to a draft so it can be synced safely.
  const ensureSubmissionId = draft => {
    if (isUuid(draft.submissionId)) return draft.submissionId;
    draft.submissionId = isUuid(draft.id) ? draft.id : makeId();
    return draft.submissionId;
  };
  // Opens the IndexedDB stores used for offline field drafts and photos.
  const openMediaDb = () => new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error("Photo storage is not available in this browser."));
      return;
    }
    const request = window.indexedDB.open(MEDIA_DB, 2);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains("photos")) request.result.createObjectStore("photos", { keyPath: "id" });
      if (!request.result.objectStoreNames.contains("drafts")) request.result.createObjectStore("drafts", { keyPath: "id" });
      if (!request.result.objectStoreNames.contains("meta")) request.result.createObjectStore("meta", { keyPath: "key" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Could not open photo storage."));
  });
  // Stores a photo blob in IndexedDB under its field-entry ID.
  const savePhoto = async (id, file) => {
    const db = await openMediaDb();
    await new Promise((resolve, reject) => {
      const transaction = db.transaction("photos", "readwrite");
      transaction.objectStore("photos").put({ id, blob: file, name: file.name, type: file.type });
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error || new Error("Could not save the photo."));
      transaction.onabort = () => reject(transaction.error || new Error("Photo saving was cancelled."));
    });
    db.close();
  };
  // Loads a saved photo blob from IndexedDB.
  const getPhoto = async (id) => {
    const db = await openMediaDb();
    const result = await new Promise((resolve, reject) => {
      const transaction = db.transaction("photos", "readonly");
      const request = transaction.objectStore("photos").get(id);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error || new Error("Could not load the saved photo."));
    });
    db.close();
    return result;
  };
  // Deletes a saved photo blob from IndexedDB.
  const removePhoto = async (id) => {
    const db = await openMediaDb();
    await new Promise((resolve, reject) => {
      const transaction = db.transaction("photos", "readwrite");
      transaction.objectStore("photos").delete(id);
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error || new Error("Could not remove the photo."));
      transaction.onabort = () => reject(transaction.error || new Error("Photo removal was cancelled."));
    });
    db.close();
  };
  // Maps an entry type to its field-app label.
  const entryTypeName = (type) => ({
    visit: "Project visit",
    "people served": "People served",
    "business metrics": "Business update",
    story: "Community story"
  }[type] || "New entry");
  // Checks draft fields and reports whether the entry is ready to submit.
  const assessDraft = (draft = {}) => {
    const missing = [];
    if (!String(draft.project || "").trim()) missing.push("Project");
    if (!["visit", "people served", "business metrics", "story"].includes(draft.entryType)) missing.push("Entry type");
    // Checks that a date string represents a real calendar date.
    const validDate = value => {
      const date = String(value || "");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
      const parsed = new Date(`${date}T00:00:00Z`);
      return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
    };
    if (!validDate(draft.entryDate)) missing.push("Date of activity");
    // Checks that a value is a non-negative number and, when requested, an integer.
    const validNumber = (value, integer = false) => String(value ?? "").trim() !== ""
      && Number.isFinite(Number(value)) && Number(value) >= 0 && (!integer || Number.isInteger(Number(value)));
    if (draft.entryType === "people served" && !validNumber(draft.peopleServed, true)) missing.push("People served");
    if (draft.entryType === "business metrics") {
      if (!validNumber(draft.employeesCount, true)) missing.push("Number of employees");
      if (!validNumber(draft.hoursWorked) || Math.abs(Number(draft.hoursWorked) * 100 - Math.round(Number(draft.hoursWorked) * 100)) > 1e-7) missing.push("Hours worked");
      if (!validNumber(draft.monthlyRevenue) || Math.abs(Number(draft.monthlyRevenue) * 100 - Math.round(Number(draft.monthlyRevenue) * 100)) > 1e-7) missing.push("Monthly revenue");
    }

    if (draft.entryType === "story" || draft.hasPhoto) {
      if (draft.hasPhoto && draft.consentGiven !== true) missing.push("Consent for the photo");
      if (!validDate(draft.consentDate)) missing.push("Consent date");
      if (draft.consentIsMinor !== true && draft.consentIsMinor !== false) missing.push("Is the person a minor?");
      if (draft.consentIsMinor === true) {
        if (!String(draft.guardianName || "").trim()) missing.push("Parent/guardian's name");
        if (!String(draft.consentName || "").trim()) missing.push("Minor's name");
      } else if (draft.consentIsMinor === false && !String(draft.consentName || "").trim()) {
        missing.push("Consenter's name");
      }
    }
    return { complete: missing.length === 0, missing };
  };
  // Checks whether a saved draft has a recoverable photo.
  const resolvePhotoState = async draft => {
    if (typeof draft.hasPhoto === "boolean") return draft.hasPhoto;
    try { return Boolean(await getPhoto(draft.id)); }
    catch (_error) { return true; }
  };
  // Returns drafts that have enough data and media to upload.
  const getUploadableDrafts = async () => {
    await ready;
    return storage.getUploadableDrafts();
  };

  const homeList = document.querySelector("[data-field-draft-list]");
  if (homeList) {
    const localDrafts = readDrafts().sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
    if (localDrafts.length) homeList.querySelector(".field-empty-drafts")?.remove();
    localDrafts.forEach((draft) => {
      const link = document.createElement("a");
      link.className = "draft-row saved-draft-row";
      link.href = `/field/new-entry?draftId=${encodeURIComponent(draft.id)}`;

      const icon = document.createElement("span");
      icon.className = "draft-icon light-icon";
      icon.setAttribute("aria-hidden", "true");
      icon.textContent = "✎";

      const copy = document.createElement("span");
      copy.className = "draft-copy";
      const projectName = document.createElement("strong");
      projectName.textContent = draft.projectName || "Choose a project";
      const subtitle = document.createElement("small");
      subtitle.textContent = `${draft.title || entryTypeName(draft.entryType)} · draft`;
      copy.append(projectName, subtitle);

      const date = document.createElement("time");
      date.textContent = draft.updatedAt ? new Date(draft.updatedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "Saved";
      link.append(icon, copy, date);
      homeList.append(link);
    });
    const count = document.querySelector("[data-field-draft-count]");
    if (count) count.textContent = String(homeList.querySelectorAll(".draft-row").length);
  }

  const draftEntriesList = document.querySelector("[data-draft-entries]");
  const allEntriesList = document.querySelector("[data-all-entries]");
  const offlineEntryNote = document.querySelector("[data-offline-entry-note]");
  if (draftEntriesList || allEntriesList) {
    const localDrafts = readDrafts().sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
    if (draftEntriesList) {
      localDrafts.forEach((draft) => {
        const card = document.createElement("a");
        card.className = "report-feed-card draft-report-card";
        card.href = `/field/new-entry?draftId=${encodeURIComponent(draft.id)}`;
        card.setAttribute("aria-label", `Open draft: ${draft.title || entryTypeName(draft.entryType)}`);
        const updatedAt = new Date(draft.updatedAt || "");
        const hasDate = !Number.isNaN(updatedAt.getTime());
        card.dataset.entryDate = hasDate ? updatedAt.toISOString() : "";

        const icon = document.createElement("span");
        icon.className = "report-feed-icon light-icon";
        icon.setAttribute("aria-hidden", "true");
        icon.textContent = "✎";

        const copy = document.createElement("div");
        copy.className = "report-feed-copy";
        const title = document.createElement("strong");
        title.textContent = draft.title || entryTypeName(draft.entryType);
        const project = document.createElement("span");
        project.textContent = `${draft.projectName || "Project not selected"} · Draft`;
        copy.append(title, project);

        const meta = document.createElement("span");
        meta.className = "report-feed-meta";

        const status = document.createElement("span");
        status.className = "report-feed-status pending";
        status.textContent = "Not sent";

        const completion = document.createElement("span");
        const readiness = assessDraft({ ...draft, hasPhoto: typeof draft.hasPhoto === "boolean" ? draft.hasPhoto : true });
        completion.className = `report-feed-completion ${readiness.complete ? "complete" : "incomplete"}`;
        completion.textContent = readiness.complete ? "✓ Ready" : "× Incomplete";
        completion.setAttribute("aria-label", readiness.complete ? "Complete and ready" : `Incomplete; missing ${readiness.missing.join(", ")}`);
        completion.title = readiness.complete ? "All required fields are complete" : `Missing: ${readiness.missing.join(", ")}`;
        if (typeof draft.hasPhoto !== "boolean") {
          resolvePhotoState(draft).then(hasPhoto => {
            const resolved = assessDraft({ ...draft, hasPhoto });
            completion.className = `report-feed-completion ${resolved.complete ? "complete" : "incomplete"}`;
            completion.textContent = resolved.complete ? "✓ Ready" : "× Incomplete";
            completion.setAttribute("aria-label", resolved.complete ? "Complete and ready" : `Incomplete; missing ${resolved.missing.join(", ")}`);
            completion.title = resolved.complete ? "All required fields are complete" : `Missing: ${resolved.missing.join(", ")}`;
          });
        }

        const date = document.createElement("time");
        date.textContent = hasDate
          ? updatedAt.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })
          : "Saved";
        if (hasDate) date.dateTime = updatedAt.toISOString();

        meta.append(completion, status, date);
        card.append(icon, copy, meta);
        draftEntriesList.append(card);
      });

      const cards = [...draftEntriesList.querySelectorAll(".report-feed-card")];
      cards.sort((a, b) => Date.parse(b.dataset.entryDate || "") - Date.parse(a.dataset.entryDate || ""));
      cards.forEach(card => draftEntriesList.append(card));
      if (cards.length) draftEntriesList.querySelector("[data-draft-empty]")?.remove();
      const draftCount = document.querySelector("[data-draft-entry-count]");
      if (draftCount) draftCount.textContent = String(cards.length);
    }
    // Disables new offline entries when the device reaches its local queue limit.
    const updateOfflineEntryLimit = () => {
      const offline = !navigator.onLine;
      [draftEntriesList, allEntriesList].filter(Boolean).forEach(list => {
        list.querySelectorAll(".report-feed-card").forEach((card, index) => {
          card.hidden = offline && index >= 10;
        });
      });
      if (offlineEntryNote) offlineEntryNote.hidden = !offline;
    };
    updateOfflineEntryLimit();
    window.addEventListener("online", updateOfflineEntryLimit);
    window.addEventListener("offline", updateOfflineEntryLimit);
  }

  window.fieldEntryDrafts = {
    STORAGE_KEY, readDrafts, writeDrafts, makeId, ensureSubmissionId, entryTypeName,
    assessDraft, getUploadableDrafts, savePhoto, getPhoto, removePhoto, ready,
    refreshDraftMirror, requestBackgroundSync,
    setLastSuccessfulSync: value => storage.setLastSuccessfulSync(value),
    getLastSuccessfulSync: () => storage.getLastSuccessfulSync()
  };
})();
