(function () {
  var button = document.querySelector(".site-topbar .menu-toggle");
  var nav = document.querySelector("#main-navigation");
  var menuLabel = button?.textContent.trim() || "Menu";
  if (button && nav) {
    button.addEventListener("click", function () {
      var isOpen = button.getAttribute("aria-expanded") === "true";
      button.setAttribute("aria-expanded", String(!isOpen));
      button.setAttribute("aria-label", isOpen ? "Open navigation" : "Close navigation");
      button.textContent = isOpen ? menuLabel : "Close";
      nav.classList.toggle("open", !isOpen);
    });
  }

  var dropdowns = Array.prototype.slice.call(document.querySelectorAll(".site-topbar .nav-dropdown"));
  // Closes dropdowns.
  function closeDropdowns(except) {
    dropdowns.forEach(function (dropdown) {
      if (dropdown === except) return;
      dropdown.classList.remove("open");
      var toggle = dropdown.querySelector(".nav-dropdown-toggle");
      if (toggle) toggle.setAttribute("aria-expanded", "false");
    });
  }

  dropdowns.forEach(function (dropdown) {
    var toggle = dropdown.querySelector(".nav-dropdown-toggle");
    if (!toggle) return;
    toggle.addEventListener("click", function () {
      var isOpen = toggle.getAttribute("aria-expanded") === "true";
      closeDropdowns(dropdown);
      dropdown.classList.toggle("open", !isOpen);
      toggle.setAttribute("aria-expanded", String(!isOpen));
    });
  });

  document.addEventListener("click", function (event) {
    if (!event.target.closest(".site-topbar .nav-dropdown")) closeDropdowns();
  });
  document.addEventListener("keydown", function (event) {
    if (event.key !== "Escape") return;
    closeDropdowns();
    var menuLabel = button?.textContent.trim() || "Menu";
  if (button && nav) {
      nav.classList.remove("open");
      button.setAttribute("aria-expanded", "false");
      button.setAttribute("aria-label", "Open navigation");
      button.textContent = menuLabel;
    }
  });
  if (nav) {
    nav.addEventListener("click", function (event) {
      if (event.target.closest("a")) {
        closeDropdowns();
        nav.classList.remove("open");
        if (button) {
          button.setAttribute("aria-expanded", "false");
          button.setAttribute("aria-label", "Open navigation");
          button.textContent = menuLabel;
        }
      }
    });
  }
})();
