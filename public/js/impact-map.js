(function () {
  const mapElement = document.getElementById("impact-google-map");
  const projectData = document.getElementById("impact-map-project-data");
  const siteData = document.getElementById("impact-map-site-data");
  const statusElement = document.getElementById("impact-map-status");
  const locationFilter = document.getElementById("map-area-filter");
  const projectTypeFilter = document.getElementById("map-pillar-filter");
  const results = document.getElementById("map-project-results");
  const count = document.getElementById("map-project-count");
  const emptyState = document.getElementById("map-project-empty");
  if (!mapElement || !projectData || !statusElement || !locationFilter || !projectTypeFilter || !results || !count || !emptyState) return;

  let projects = [];
  let sites = [];
  try {
    projects = JSON.parse(projectData.textContent || "[]");
    sites = JSON.parse(siteData?.textContent || "[]");
  } catch (_error) {
    statusElement.textContent = "Project locations could not be loaded.";
    return;
  }

  const projectById = new Map(projects.map(project => [String(project.project_id), project]));
  const cards = Array.from(results.querySelectorAll("[data-project-id]"));
  const markers = new Map();
  const siteMarkers = new Map();
  let map = null;
  let selectedProjectId = null;
  // Handles normalized.
  function normalized(value) {
    return String(value || "").trim().toLocaleLowerCase();
  }
  // Shows map status.
  function showMapStatus(message) {
    statusElement.textContent = message;
    statusElement.hidden = false;
  }
  // Handles apply filters.
  function applyFilters() {
    const location = normalized(locationFilter.value);
    const projectType = normalized(projectTypeFilter.value);
    let visibleCount = 0;

    cards.forEach(card => {
      const matches = (!location || normalized(card.dataset.location) === location)
        && (!projectType || normalized(card.dataset.projectType) === projectType);
      card.closest("[data-project-item]").hidden = !matches;
      if (matches) visibleCount += 1;

      const marker = markers.get(card.dataset.projectId);
      if (marker && map) marker.map = matches ? map : null;
    });
    siteMarkers.forEach((marker, siteId) => {
      const site = sites.find(item => String(item.site_id) === siteId);
      const projectMatches = selectedProjectId && String(site?.project_id) === selectedProjectId;
      const locationMatches = !location || normalized(site?.location_name) === location;
      const toggle = Array.from(results.querySelectorAll("[data-site-project-id]"))
        .find(item => item.dataset.siteProjectId === selectedProjectId);
      marker.map = toggle?.getAttribute("aria-pressed") === "true" && projectMatches && locationMatches ? map : null;
    });

    count.textContent = visibleCount === cards.length
      ? `Showing all ${visibleCount} projects`
      : `Showing ${visibleCount} of ${cards.length} projects`;
    emptyState.hidden = visibleCount > 0;

    if (selectedProjectId && cards.some(card => card.dataset.projectId === selectedProjectId && card.closest("[data-project-item]").hidden)) {
      selectedProjectId = null;
    }
    if (!selectedProjectId) results.querySelectorAll("[data-site-project-id]").forEach(toggle => {
      toggle.setAttribute("aria-pressed", "false");
      toggle.textContent = "Show Individual Sites";
    });
    cards.forEach(card => card.setAttribute("aria-pressed", String(card.dataset.projectId === selectedProjectId)));
    markers.forEach((marker, projectId) => {
      marker.content?.classList.toggle("is-selected", projectId === selectedProjectId);
    });
  }
  // Handles select project.
  function selectProject(project) {
    const projectId = String(project.project_id);
    const card = cards.find(item => item.dataset.projectId === projectId);
    if (!card || card.closest("[data-project-item]").hidden) return;

    selectedProjectId = projectId;
    results.querySelectorAll("[data-site-project-id]").forEach(toggle => {
      if (toggle.dataset.siteProjectId !== projectId) {
        toggle.setAttribute("aria-pressed", "false");
        toggle.textContent = "Show Individual Sites";
      }
    });
    cards.forEach(item => item.setAttribute("aria-pressed", String(item === card)));
    markers.forEach((item, id) => item.content?.classList.toggle("is-selected", id === projectId));
    card.scrollIntoView({ block: "nearest", behavior: "smooth" });

    const marker = markers.get(projectId);
    if (marker && map) {
      map.panTo(marker.position);
      if (map.getZoom() < 9) map.setZoom(9);
    }
    applyFilters();
  }

  locationFilter.addEventListener("change", applyFilters);
  projectTypeFilter.addEventListener("change", applyFilters);
  cards.forEach(card => {
    card.addEventListener("click", () => {
      const project = projectById.get(card.dataset.projectId);
      if (project) selectProject(project);
    });
  });

  const requestedProjectId = new URLSearchParams(window.location.search).get("projectId")
    || new URLSearchParams(window.location.search).get("project");
  const requestedProject = requestedProjectId ? projectById.get(requestedProjectId) : null;
  if (requestedProject) {
    const requestedCard = cards.find(card => card.dataset.projectId === String(requestedProject.project_id));
    if (requestedCard) {
      locationFilter.value = requestedCard.dataset.location;
      projectTypeFilter.value = requestedCard.dataset.projectType;
      applyFilters();
      selectProject(requestedProject);
    }
  }

  const emptyMapMessage = !projects.length
    ? mapElement.dataset.dataState === "database-migration-needed"
      ? "The project map schema is incomplete. Apply any pending migrations from database/sql/migrations/ and database/sql/add-public-impact-map.sql, then refresh."
      : mapElement.dataset.dataState === "database-unavailable"
        ? "The project database is unavailable. Published project locations will appear when it reconnects."
        : "No published projects with reviewed public locations are available yet."
    : "";

  const apiKey = mapElement.dataset.apiKey;
  if (!apiKey) {
    showMapStatus("Add GOOGLE_MAPS_API_KEY to the local environment to display the interactive map. Project briefs and filters remain available.");
    return;
  }

  window.gm_authFailure = function () {
    showMapStatus("Google Maps could not authenticate this site. Check the API key and its website restrictions.");
  };

  window.initSRCImpactMap = async function () {
    try {
      const [{ Map }, { AdvancedMarkerElement }] = await Promise.all([
        google.maps.importLibrary("maps"),
        google.maps.importLibrary("marker")
      ]);
      map = new Map(mapElement, {
        center: { lat: -9.4, lng: 160.1 },
        zoom: 5,
        minZoom: 4,
        maxZoom: 13,
        mapId: mapElement.dataset.mapId || "DEMO_MAP_ID",
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: true,
        clickableIcons: false,
        restriction: {
          latLngBounds: { north: -4, south: -13, east: 171, west: 154 },
          strictBounds: false
        }
      });

      const bounds = new google.maps.LatLngBounds();
      projects.forEach(project => {
        const projectId = String(project.project_id);
        const position = { lat: Number(project.latitude), lng: Number(project.longitude) };
        const pin = document.createElement("div");
        pin.className = "impact-map-pin";
        pin.setAttribute("aria-hidden", "true");
        const marker = new AdvancedMarkerElement({
          map,
          position,
          title: project.project_name,
          gmpClickable: true,
          content: pin
        });
        marker.addEventListener("gmp-click", () => selectProject(project));
        markers.set(projectId, marker);
        bounds.extend(position);
      });

      sites.forEach(site => {
        const siteId = String(site.site_id);
        const pin = document.createElement("div");
        pin.className = "impact-map-pin impact-site-pin";
        pin.setAttribute("aria-hidden", "true");
        const marker = new AdvancedMarkerElement({
          map: null,
          position: { lat: Number(site.latitude), lng: Number(site.longitude) },
          title: `${site.site_name} · ${site.project_name}`,
          gmpClickable: true,
          content: pin
        });
        marker.addEventListener("gmp-click", () => {
          map.panTo(marker.position);
          if (map.getZoom() < 10) map.setZoom(10);
          siteMarkers.forEach(item => item.content?.classList.remove("is-selected"));
          pin.classList.add("is-selected");
        });
        siteMarkers.set(siteId, marker);
      });

      if (projects.length > 1) map.fitBounds(bounds, 48);
      else if (projects.length === 1) {
        map.setCenter({ lat: Number(projects[0].latitude), lng: Number(projects[0].longitude) });
        map.setZoom(7);
      }
      applyFilters();
      if (requestedProject) selectProject(requestedProject);
      if (emptyMapMessage) showMapStatus(emptyMapMessage);
      else statusElement.hidden = true;
    } catch (_error) {
      showMapStatus("The interactive map could not load. Project briefs and filters remain available.");
    }
  };

  results.addEventListener("click", event => {
    const selectButton = event.target.closest("[data-select-project]");
    if (selectButton) {
      const project = projectById.get(selectButton.dataset.selectProject);
      if (project) selectProject(project);
      return;
    }
    const toggle = event.target.closest("[data-site-project-id]");
    if (!toggle) return;
    const projectId = toggle.dataset.siteProjectId;
    const project = projectById.get(projectId);
    const show = selectedProjectId !== projectId || toggle.getAttribute("aria-pressed") !== "true";
    if (project) selectProject(project);
    toggle.setAttribute("aria-pressed", String(show));
    toggle.textContent = show ? "Hide Individual Sites" : "Show Individual Sites";
    applyFilters();
  });

  const apiScript = document.createElement("script");
  apiScript.async = true;
  apiScript.src = "https://maps.googleapis.com/maps/api/js?key=" + encodeURIComponent(apiKey)
    + "&loading=async&libraries=marker&callback=initSRCImpactMap&v=weekly";
  apiScript.onerror = function () {
    showMapStatus("The Google Maps script could not load. Check your connection and API key configuration.");
  };
  document.head.append(apiScript);
})();
