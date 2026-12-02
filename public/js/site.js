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
const pendingDraftCount = document.querySelector('[data-pending-draft-count]');
const lastSyncCheck = document.querySelector('[data-last-sync-check]');
const LAST_SYNC_CHECK_KEY = 'srca-field-last-sync-check-v1';
const refreshSyncDetails = () => {
  if (pendingDraftCount) {
    const drafts = window.fieldEntryDrafts?.readDrafts?.() || [];
    pendingDraftCount.textContent = String(drafts.length);
  }
  if (lastSyncCheck) {
    let checkedAt = null;
    try { checkedAt = localStorage.getItem(LAST_SYNC_CHECK_KEY); } catch (_error) { /* Storage may be unavailable. */ }
    const date = checkedAt ? new Date(checkedAt) : null;
    lastSyncCheck.textContent = date && !Number.isNaN(date.getTime())
      ? date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
      : 'Not checked yet';
  }
};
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
  refreshSyncDetails();
  window.addEventListener('online', updateConnection);
  window.addEventListener('offline', updateConnection);
}
if (syncButton) syncButton.addEventListener('click', () => {
  if (!navigator.onLine) return;
  syncButton.classList.add('syncing'); syncButton.innerHTML = '<span>↻</span> Syncing';
  window.setTimeout(() => {
    syncButton.classList.remove('syncing');
    syncButton.innerHTML = '<span>↻</span> Sync now';
    if (lastSyncCheck) {
      try { localStorage.setItem(LAST_SYNC_CHECK_KEY, new Date().toISOString()); } catch (_error) { /* Storage may be unavailable. */ }
      refreshSyncDetails();
    }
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

const inquiryCountryOptions = [
  'Solomon Islands', 'United States', 'Australia', 'New Zealand', 'Fiji', 'Papua New Guinea', 'Other'
];
const inquiryRegionsByCountry = {
  'Solomon Islands': ['Central Province', 'Choiseul Province', 'Guadalcanal Province', 'Isabel Province', 'Makira-Ulawa Province', 'Malaita Province', 'Rennell and Bellona Province', 'Temotu Province', 'Western Province'],
  'United States': ['Alabama', 'Alaska', 'Arizona', 'Arkansas', 'California', 'Colorado', 'Connecticut', 'Delaware', 'District of Columbia', 'Florida', 'Georgia', 'Hawaii', 'Idaho', 'Illinois', 'Indiana', 'Iowa', 'Kansas', 'Kentucky', 'Louisiana', 'Maine', 'Maryland', 'Massachusetts', 'Michigan', 'Minnesota', 'Mississippi', 'Missouri', 'Montana', 'Nebraska', 'Nevada', 'New Hampshire', 'New Jersey', 'New Mexico', 'New York', 'North Carolina', 'North Dakota', 'Ohio', 'Oklahoma', 'Oregon', 'Pennsylvania', 'Rhode Island', 'South Carolina', 'South Dakota', 'Tennessee', 'Texas', 'Utah', 'Vermont', 'Virginia', 'Washington', 'West Virginia', 'Wisconsin', 'Wyoming'],
  'Australia': ['Australian Capital Territory', 'New South Wales', 'Northern Territory', 'Queensland', 'South Australia', 'Tasmania', 'Victoria', 'Western Australia'],
  'New Zealand': ['Northland', 'Auckland', 'Waikato', 'Bay of Plenty', 'Gisborne', "Hawke's Bay", 'Taranaki', 'Manawatū-Whanganui', 'Wellington', 'Tasman', 'Nelson', 'Marlborough', 'West Coast', 'Canterbury', 'Otago', 'Southland'],
  'Fiji': ['Central Division', 'Eastern Division', 'Northern Division', 'Western Division', 'Rotuma'],
  'Papua New Guinea': ['Bougainville', 'Central Province', 'East New Britain', 'East Sepik', 'Eastern Highlands', 'Enga', 'Gulf', 'Hela', 'Jiwaka', 'Madang', 'Manus', 'Milne Bay', 'Morobe', 'National Capital District', 'New Ireland', 'Oro', 'Simbu', 'Southern Highlands', 'West New Britain', 'West Sepik', 'Western Province', 'Western Highlands'],
  'Other': []
};
const inquiryForm = document.querySelector('[data-inquiry-form]');
if (inquiryForm) {
  const inquiryType = inquiryForm.querySelector('[name="inquiry_type"]');
  const countryInput = inquiryForm.querySelector('[name="country"]');
  const countryList = inquiryForm.querySelector('#inquiry-countries');
  const regionList = inquiryForm.querySelector('#inquiry-regions');
  const givingRangeField = inquiryForm.querySelector('[data-giving-range-field]');
  const givingRangeInput = inquiryForm.querySelector('[data-giving-range-input]');
  const fundingCheckboxes = inquiryForm.querySelectorAll('[name="support_types"][value="funding"]');
  const organizationToggle = inquiryForm.querySelector('[data-organization-toggle]');
  const organizationField = inquiryForm.querySelector('[data-organization-field]');
  const organizationInputs = inquiryForm.querySelectorAll('[data-organization-field-input]');
  const updateInquiryFields = () => {
    const selectedType = inquiryType ? inquiryType.value : '';
    inquiryForm.querySelectorAll('[data-inquiry-types]').forEach((field) => {
      const visible = field.dataset.inquiryTypes.split(',').includes(selectedType);
      field.hidden = !visible;
      field.querySelectorAll('[data-type-input]').forEach((input) => {
        input.required = visible;
        if (!visible) input.value = '';
      });
    });
    if (organizationToggle && organizationField) {
      organizationField.hidden = !organizationToggle.checked;
      organizationInputs.forEach((input) => {
        input.required = organizationToggle.checked;
        if (!organizationToggle.checked) input.value = '';
      });
    }
  };
  const setSuggestions = (list, values) => {
    if (!list) return;
    list.replaceChildren(...values.map((value) => {
      const option = document.createElement('option');
      option.value = value;
      return option;
    }));
  };
  setSuggestions(countryList, inquiryCountryOptions);
  const updateRegionSuggestions = () => {
    const country = countryInput ? countryInput.value.trim() : '';
    const regionKey = inquiryCountryOptions.find((option) => option.toLowerCase() === country.toLowerCase());
    setSuggestions(regionList, regionKey ? inquiryRegionsByCountry[regionKey] || [] : []);
  };
  if (countryInput) {
    countryInput.addEventListener('input', updateRegionSuggestions);
    countryInput.addEventListener('change', updateRegionSuggestions);
  }
  const updateGivingRange = () => {
    if (!givingRangeField || !givingRangeInput) return;
    const fundingSelected = [...fundingCheckboxes].some((checkbox) => checkbox.checked);
    givingRangeField.hidden = !fundingSelected;
    givingRangeInput.required = fundingSelected;
    if (!fundingSelected) givingRangeInput.value = '';
  };
  fundingCheckboxes.forEach((checkbox) => checkbox.addEventListener('change', updateGivingRange));
  updateGivingRange();
  if (inquiryType && inquiryType.tagName === 'SELECT') inquiryType.addEventListener('change', updateInquiryFields);
  if (organizationToggle) organizationToggle.addEventListener('change', updateInquiryFields);
  updateInquiryFields();

  inquiryForm.querySelectorAll('[data-required-choice-group]').forEach((group) => {
    group.addEventListener('change', () => {
      if (group.querySelector('input[type="checkbox"]:checked')) group.querySelector('.choice-error').textContent = '';
    });
  });
  inquiryForm.addEventListener('submit', (event) => {
    const emptyGroups = [...inquiryForm.querySelectorAll('[data-required-choice-group]')]
      .filter((group) => !group.querySelector('input[type="checkbox"]:checked'));
    if (emptyGroups.length) {
      event.preventDefault();
      emptyGroups.forEach((group) => { group.querySelector('.choice-error').textContent = 'Select at least one option.'; });
      emptyGroups[0].querySelector('input[type="checkbox"]').focus();
      return;
    }
  });
}
