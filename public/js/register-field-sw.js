(() => {
  if (!("serviceWorker" in navigator)) return;
  // Updates worker.
  const updateWorker = registration => registration?.update().catch(() => {});
  navigator.serviceWorker.register("/sw.js", { scope: "/field/", updateViaCache: "none" })
    .then(registration => {
      updateWorker(registration);
      window.addEventListener("online", () => updateWorker(registration));
      return navigator.serviceWorker.ready;
    })
    .then(async registration => {
      if (navigator.onLine) registration.active?.postMessage({ type: "CACHE_FIELD_APP_PAGES" });
      await window.fieldEntryDrafts?.ready;
      if (navigator.onLine) {
        registration.active?.postMessage({ type: "CACHE_NEW_ENTRY_SHELL" });
      }
      await window.fieldEntryDrafts?.requestBackgroundSync?.();
    })
    .catch(error => console.error("Field service worker registration failed:", error));
})();
