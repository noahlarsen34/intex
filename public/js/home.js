// Homepage reveal behavior: show sections as they enter the viewport and honor
// reduced-motion preferences so content remains visible without animation.
(function () {
  var backToTop = document.querySelector(".back-to-top");
  if (backToTop) {
    var updateBackToTop = function () {
      backToTop.classList.toggle("visible", window.scrollY > 320);
    };
    window.addEventListener("scroll", updateBackToTop, { passive: true });
    updateBackToTop();
  }

  var vmTabs = Array.from(document.querySelectorAll("[data-vm-tab]"));
  var vmStage = document.querySelector(".vm-stage");
  var vmCopy = document.querySelector(".vm-copy");
  var vmLayers = vmCopy ? Array.from(vmCopy.querySelectorAll(".vm-copy-content")) : [];
  var vmPhotos = Array.from(document.querySelectorAll("[data-vm-photo]"));
  if (vmTabs.length && vmStage && vmCopy && vmLayers.length === 2) {
    var activeVmLayer = vmLayers.find(function (layer) { return layer.classList.contains("is-active"); });
    var setVmTab = function (tab, focusTab) {
      var name = tab.dataset.vmTab;
      if (vmStage.dataset.active === name) return;
      vmTabs.forEach(function (item) {
        var selected = item === tab;
        item.setAttribute("aria-selected", String(selected));
        item.tabIndex = selected ? 0 : -1;
      });
      if (focusTab) tab.focus();
      var nextVmLayer = vmLayers.find(function (layer) { return layer !== activeVmLayer; });
      var template = vmStage.querySelector('[data-vm-content="' + name + '"]');
      nextVmLayer.innerHTML = template.innerHTML;
      nextVmLayer.setAttribute("aria-hidden", "false");
      activeVmLayer.setAttribute("aria-hidden", "true");
      vmStage.dataset.active = name;
      vmPhotos.forEach(function (photo) {
        photo.setAttribute("aria-hidden", String(photo.dataset.vmPhoto !== name));
      });
      vmCopy.setAttribute("aria-labelledby", tab.id);
      activeVmLayer.classList.remove("is-active");
      nextVmLayer.classList.add("is-active");
      activeVmLayer = nextVmLayer;
    };
    vmTabs.forEach(function (tab, index) {
      tab.addEventListener("click", function () { setVmTab(tab, false); });
      tab.addEventListener("keydown", function (event) {
        var next = index;
        if (event.key === "ArrowRight") next = (index + 1) % vmTabs.length;
        else if (event.key === "ArrowLeft") next = (index - 1 + vmTabs.length) % vmTabs.length;
        else if (event.key === "Home") next = 0;
        else if (event.key === "End") next = vmTabs.length - 1;
        else return;
        event.preventDefault();
        setVmTab(vmTabs[next], true);
      });
    });
  }
  if (vmStage) {
    if ("IntersectionObserver" in window) {
      var vmPhotoObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          vmStage.classList.add("photos-ready");
          vmPhotoObserver.unobserve(vmStage);
        });
      }, { threshold: 0.15 });
      vmPhotoObserver.observe(vmStage);
    } else {
      vmStage.classList.add("photos-ready");
    }
  }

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

