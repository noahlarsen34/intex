(() => {
  const DB_NAME = "srca-field-entry-media-v1";
  const DB_VERSION = 2;
  // Handles valid uuid.
  const validUuid = value => /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value || "");
  // Builds uuid.
  const makeUuid = () => {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = [...bytes].map(byte => byte.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  };
  // Handles open.
  const open = () => new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) {
      reject(new Error("IndexedDB is not available in this browser."));
      return;
    }
    const request = globalThis.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("photos")) db.createObjectStore("photos", { keyPath: "id" });
      if (!db.objectStoreNames.contains("drafts")) db.createObjectStore("drafts", { keyPath: "id" });
      if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta", { keyPath: "key" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Could not open field storage."));
    request.onblocked = () => reject(new Error("Close other field app tabs to finish updating offline storage."));
  });
  // Handles transaction result.
  const transactionResult = async (stores, mode, action) => {
    const db = await open();
    try {
      return await new Promise((resolve, reject) => {
        const transaction = db.transaction(stores, mode);
        let result;
        try {
          result = action(transaction);
        } catch (error) {
          transaction.abort();
          reject(error);
          return;
        }
        transaction.oncomplete = () => resolve(result && "result" in result ? result.result : result);
        transaction.onerror = () => reject(transaction.error || new Error("Field storage could not be updated."));
        transaction.onabort = () => reject(transaction.error || new Error("Field storage update was cancelled."));
      });
    } finally {
      db.close();
    }
  };
  // Returns drafts.
  const getDrafts = () => transactionResult("drafts", "readonly", tx => tx.objectStore("drafts").getAll());
  // Handles replace drafts.
  const replaceDrafts = drafts => transactionResult("drafts", "readwrite", tx => {
    const store = tx.objectStore("drafts");
    store.clear();
    drafts.forEach(draft => store.put(draft));
  });
  // Migrates legacy drafts.
  const migrateLegacyDrafts = legacyDrafts => transactionResult(["drafts", "meta"], "readwrite", tx => {
    const drafts = tx.objectStore("drafts");
    const meta = tx.objectStore("meta");
    const markerRequest = meta.get("legacy-drafts-imported-v1");
    const result = { drafts: [] };
    markerRequest.onsuccess = () => {
      if (!markerRequest.result) {
        legacyDrafts.forEach(draft => {
          if (!validUuid(draft.submissionId)) draft.submissionId = validUuid(draft.id) ? draft.id : makeUuid();
          drafts.put(draft);
        });
        meta.put({ key: "legacy-drafts-imported-v1", value: true });
      }
      const allDraftsRequest = drafts.getAll();
      allDraftsRequest.onsuccess = () => { result.drafts = allDraftsRequest.result || []; };
    };
    return result;
  }).then(result => result?.drafts || []);
  // Stores a photo blob in IndexedDB under its field-entry ID.
  const savePhoto = async (id, file) => transactionResult("photos", "readwrite", tx => {
    tx.objectStore("photos").put({ id, blob: file, name: file.name || "field-photo.jpg", type: file.type || "image/jpeg" });
  });
  // Reads photo.
  const readPhoto = id => transactionResult("photos", "readonly", tx => tx.objectStore("photos").get(id));
  // Removes queue item.
  const removeQueueItem = id => transactionResult(["drafts", "photos"], "readwrite", tx => {
    tx.objectStore("drafts").delete(id);
    tx.objectStore("photos").delete(id);
  });
  // Sets last successful sync.
  const setLastSuccessfulSync = value => transactionResult("meta", "readwrite", tx => {
    tx.objectStore("meta").put({ key: "last-successful-sync-v1", value });
  });
  // Returns last successful sync.
  const getLastSuccessfulSync = () => transactionResult("meta", "readonly", tx =>
    tx.objectStore("meta").get("last-successful-sync-v1")).then(record => record?.value || null);
  // Handles complete queue item.
  const completeQueueItem = (id, syncedAt) => transactionResult(["drafts", "photos", "meta"], "readwrite", tx => {
    tx.objectStore("drafts").delete(id);
    tx.objectStore("photos").delete(id);
    tx.objectStore("meta").put({ key: "last-successful-sync-v1", value: syncedAt });
  });
  // Deletes a saved photo blob from IndexedDB.
  const removePhoto = id => transactionResult("photos", "readwrite", tx => tx.objectStore("photos").delete(id));
  // Checks that a date string represents a real calendar date.
  const validDate = value => {
    const date = String(value || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
    const parsed = new Date(`${date}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
  };
  // Checks draft fields and reports whether the entry is ready to submit.
  const assessDraft = (draft = {}) => {
    const missing = [];
    if (!String(draft.project || "").trim()) missing.push("Project");
    if (!["visit", "people served", "business metrics", "story"].includes(draft.entryType)) missing.push("Entry type");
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
  // Returns drafts that have enough data and media to upload.
  const getUploadableDrafts = async () => {
    const drafts = await getDrafts();
    return Promise.all(drafts.map(async draft => {
      const photo = await readPhoto(draft.id).catch(() => null);
      const hasPhoto = Boolean(draft.hasPhoto || photo?.blob);
      return { ...draft, hasPhoto, photoMissing: hasPhoto && !photo?.blob };
    })).then(items => items.filter(draft => !draft.photoMissing && !draft.locationCapturePending && assessDraft(draft).complete));
  };

  globalThis.fieldEntryStore = {
    open, getDrafts, replaceDrafts, migrateLegacyDrafts, savePhoto,
    readPhoto, removePhoto, removeQueueItem, completeQueueItem,
    setLastSuccessfulSync, getLastSuccessfulSync, assessDraft, getUploadableDrafts
  };
})();
