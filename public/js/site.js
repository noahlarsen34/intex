// Legacy public preview header: toggle the responsive navigation in views/index.ejs.
const menuButton = document.querySelector('.menu-button');
if (menuButton) menuButton.addEventListener('click', () => {
  const open = menuButton.getAttribute('aria-expanded') === 'true';
  menuButton.setAttribute('aria-expanded', String(!open));
  document.querySelector('#public-nav').classList.toggle('open');
});
// Admin dashboard: reveal the fixed staff sidebar on narrow screens.
const sidebarToggle = document.querySelector('.sidebar-toggle');
if (sidebarToggle) sidebarToggle.addEventListener('click', () => {
  const open = document.body.classList.toggle('sidebar-open');
  sidebarToggle.setAttribute('aria-expanded', String(open));
});
// Field app preview: simulate sync feedback locally; this does not upload data.
const projectFilters = document.querySelector('.project-filters');
if (projectFilters) {
  for (const select of projectFilters.querySelectorAll('select')) {
    select.addEventListener('change', () => projectFilters.requestSubmit());
  }
}
const connectionCard = document.querySelector('.field-connection-card');
const syncButton = document.querySelector('.field-connection-card .sync-button');
if (connectionCard) {
  const connectionLabel = connectionCard.querySelector('.connection-label');
  const connectionDetail = connectionCard.querySelector('.connection-detail');
  const updateConnection = () => {
    const online = navigator.onLine;
    connectionCard.classList.toggle('offline', !online);
    connectionLabel.textContent = online ? 'Online' : 'Offline';
    connectionDetail.textContent = online ? 'Connection available' : 'No network connection';
    syncButton.disabled = !online;
  };
  updateConnection();
  window.addEventListener('online', updateConnection);
  window.addEventListener('offline', updateConnection);
}
if (syncButton) syncButton.addEventListener('click', () => {
  if (!navigator.onLine) return;
  syncButton.classList.add('syncing'); syncButton.innerHTML = '<span>↻</span> Syncing';
  window.setTimeout(() => {
    syncButton.classList.remove('syncing');
    syncButton.innerHTML = '<span>↻</span> Sync now';
    const toast = document.querySelector('.toast');
    if (toast) {
      toast.classList.add('show');
      window.setTimeout(() => toast.classList.remove('show'), 3000);
    }
  }, 800);
});

const mapProjects = {
  honiara: { name: 'School fees and learning essentials', location: 'Honiara area, Guadalcanal (illustrative)', image: '/images/education.jpg', alt: 'Students gathered in a classroom', description: 'Example education project record showing support for fees, uniforms, books, and school supplies.', status: 'Sample record · Illustrative', updated: 'November 30, 2026 (sample date)', metrics: '977 children supported organization-wide; project-specific count not provided.' },
  malaita: { name: 'Household water and sanitation', location: 'Malaita Province (illustrative)', image: '/images/water-tank.jpg', alt: 'Household water tank installation', description: 'Example WASH record showing a water tank, toilet, shower, and sink at a household.', status: 'Sample record · Illustrative', updated: 'November 30, 2026 (sample date)', metrics: '105 stations built and 450+ people served organization-wide; site-specific count not provided.' },
  makira: { name: 'Local livelihoods and skills', location: 'Makira Province (illustrative)', image: '/images/business-class.jpg', alt: 'Community members at a business class', description: 'Example livelihoods record. A possible partner initiative in Makira is being explored; no project outcome is claimed here.', status: 'Planning example · Not confirmed', updated: 'November 30, 2026 (sample date)', metrics: 'No location-specific outcome published.' }
};
const mapPanel = document.querySelector('#map-project-detail');
if (mapPanel) document.querySelectorAll('[data-map-project]').forEach((marker) => marker.addEventListener('click', () => {
  const project = mapProjects[marker.dataset.mapProject];
  if (!project) return;
  document.querySelectorAll('[data-map-project]').forEach((item) => item.setAttribute('aria-pressed', String(item === marker)));
  mapPanel.innerHTML = `<img src="${project.image}" alt="${project.alt}"><span class="eyebrow">${project.status}</span><h3>${project.name}</h3><p class="map-detail-location">${project.location}</p><p>${project.description}</p><dl><div><dt>Last updated</dt><dd>${project.updated}</dd></div><div><dt>Impact metrics</dt><dd>${project.metrics}</dd></div></dl>`;
}));

const impactRequestForm = document.querySelector('#impact-request-form');
if (impactRequestForm) impactRequestForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const values = new FormData(impactRequestForm);
  const body = ['Name: ' + values.get('name'), 'Email: ' + values.get('email'), 'Organization: ' + (values.get('organization') || 'Not provided'), 'Information requested: ' + values.get('requested'), '', values.get('message')].join('\n');
  window.location.href = 'mailto:info@solomonrise.org?subject=' + encodeURIComponent('Impact information request') + '&body=' + encodeURIComponent(body);
});
