const menuButton = document.querySelector('.menu-button');
if (menuButton) menuButton.addEventListener('click', () => {
  const open = menuButton.getAttribute('aria-expanded') === 'true';
  menuButton.setAttribute('aria-expanded', String(!open));
  document.querySelector('#public-nav').classList.toggle('open');
});
const sidebarToggle = document.querySelector('.sidebar-toggle');
if (sidebarToggle) sidebarToggle.addEventListener('click', () => {
  const open = document.body.classList.toggle('sidebar-open');
  sidebarToggle.setAttribute('aria-expanded', String(open));
});
const projectFilters = document.querySelector('.project-filters');
if (projectFilters) {
  for (const select of projectFilters.querySelectorAll('select')) {
    select.addEventListener('change', () => projectFilters.requestSubmit());
  }
}
const syncButton = document.querySelector('.sync-button');
if (syncButton) syncButton.addEventListener('click', () => {
  syncButton.classList.add('syncing'); syncButton.innerHTML = '<span>↻</span> Syncing';
  window.setTimeout(() => { syncButton.classList.remove('syncing'); syncButton.innerHTML = '<span>✓</span> Synced'; const toast = document.querySelector('.toast'); toast.classList.add('show'); window.setTimeout(() => toast.classList.remove('show'), 2400); }, 800);
});
