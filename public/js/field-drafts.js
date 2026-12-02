(() => {
  const STORAGE_KEY = "srca-field-report-drafts-v1";
  const MEDIA_DB = "srca-field-entry-media-v1";
  const readDrafts = () => {
    try {
      const drafts = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      return Array.isArray(drafts) ? drafts : [];
    } catch (_error) {
      return [];
    }
  };

  const writeDrafts = (drafts) => localStorage.setItem(STORAGE_KEY, JSON.stringify(drafts));
  const makeId = () => window.crypto?.randomUUID?.() || `draft-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const openMediaDb = () => new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error("Photo storage is not available in this browser."));
      return;
    }
    const request = window.indexedDB.open(MEDIA_DB, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains("photos")) request.result.createObjectStore("photos", { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Could not open photo storage."));
  });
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
  const entryTypeName = (type) => ({
    visit: "Project visit",
    "people served": "People served",
    "business metrics": "Business update",
    story: "Community story"
  }[type] || "New entry");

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
        const card = document.createElement("article");
        card.className = "report-feed-card draft-report-card";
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

        const date = document.createElement("time");
        date.textContent = hasDate
          ? updatedAt.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })
          : "Saved";
        if (hasDate) date.dateTime = updatedAt.toISOString();

        meta.append(status, date);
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

  window.fieldEntryDrafts = { STORAGE_KEY, readDrafts, writeDrafts, makeId, entryTypeName, savePhoto, getPhoto, removePhoto };
})();
