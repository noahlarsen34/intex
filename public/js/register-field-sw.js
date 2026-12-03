(() => {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register("/sw.js", { scope: "/field/" })
    .then(() => navigator.serviceWorker.ready)
    .then(async registration => {
      await window.fieldEntryDrafts?.ready;
      const hasLocalDrafts = window.fieldEntryDrafts?.readDrafts?.().length > 0;
      if ((location.pathname === "/field/new-entry" || hasLocalDrafts) && navigator.onLine) {
        registration.active?.postMessage({ type: "CACHE_NEW_ENTRY_SHELL" });
      }
      await window.fieldEntryDrafts?.requestBackgroundSync?.();
    })
    .catch(error => console.error("Field service worker registration failed:", error));
})();
