(function () {
  var button = document.querySelector(".site-topbar .menu-toggle");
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
