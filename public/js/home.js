// Homepage reveal behavior: show sections as they enter the viewport and honor
// reduced-motion preferences so content remains visible without animation.
(function () {
  var els = document.querySelectorAll(".reveal");
  if (!("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    els.forEach(function (e) { e.classList.add("shown"); }); return;
  }
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (en) {
      if (!en.isIntersecting) return;
      var el = en.target; el.style.transitionDelay = (el.dataset.delay || 0) + "ms";
      el.classList.add("shown"); io.unobserve(el);
    });
  }, { threshold: 0.15 });
  els.forEach(function (e) { io.observe(e); });
})();

(function () {
  // Homepage-only responsive menu; aria-expanded tracks the visible nav state.
  var button = document.querySelector(".menu-toggle");
  var nav = document.querySelector("#main-navigation");
  if (!button || !nav) return;
  button.addEventListener("click", function () {
    var isOpen = button.getAttribute("aria-expanded") === "true";
    button.setAttribute("aria-expanded", String(!isOpen));
    button.setAttribute("aria-label", isOpen ? "Open navigation" : "Close navigation");
    button.textContent = isOpen ? "Menu" : "Close";
    nav.classList.toggle("open", !isOpen);
  });
})();
