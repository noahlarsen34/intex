(function () {
  const mapElement = document.getElementById("impact-google-map");
  const projectData = document.getElementById("impact-map-project-data");
  const statusElement = document.getElementById("impact-map-status");
  const areaFilter = document.getElementById("map-area-filter");
  const pillarFilter = document.getElementById("map-pillar-filter");
  const results = document.getElementById("map-project-results");
  const count = document.getElementById("map-project-count");
  const emptyState = document.getElementById("map-project-empty");
  if (!mapElement || !projectData || !statusElement || !areaFilter || !pillarFilter || !results || !count || !emptyState) return;

  let projects = [];
  try {
    projects = JSON.parse(projectData.textContent || "[]");
  } catch (_error) {
    statusElement.textContent = "Project locations could not be loaded.";
    return;
  }

  const projectById = new Map(projects.map(project => [String(project.project_id), project]));
  const cards = Array.from(results.querySelectorAll("[data-project-id]"));
  const markers = new Map();
  let map = null;
  let selectedProjectId = null;

  function normalized(value) {
    return String(value || "").trim().toLocaleLowerCase();
  }

  function showMapStatus(message) {
    statusElement.textContent = message;
    statusElement.hidden = false;
  }

  function applyFilters() {
    const area = normalized(areaFilter.value);
    const pillar = normalized(pillarFilter.value);
    let visibleCount = 0;

    cards.forEach(card => {
      const matches = (!area || normalized(card.dataset.area) === area)
        && (!pillar || normalized(card.dataset.pillar) === pillar);
      card.hidden = !matches;
      if (matches) visibleCount += 1;

      const marker = markers.get(card.dataset.projectId);
      if (marker && map) marker.map = matches ? map : null;
    });

    count.textContent = visibleCount === cards.length
      ? `Showing all ${visibleCount} projects`
      : `Showing ${visibleCount} of ${cards.length} projects`;
    emptyState.hidden = visibleCount > 0;

    if (selectedProjectId && cards.some(card => card.dataset.projectId === selectedProjectId && card.hidden)) {
      selectedProjectId = null;
    }
    cards.forEach(card => card.setAttribute("aria-pressed", String(card.dataset.projectId === selectedProjectId)));
  }

  function selectProject(project) {
    const projectId = String(project.project_id);
    const card = cards.find(item => item.dataset.projectId === projectId);
    if (!card || card.hidden) return;

    selectedProjectId = projectId;
    cards.forEach(item => item.setAttribute("aria-pressed", String(item === card)));
    card.scrollIntoView({ block: "nearest", behavior: "smooth" });

    const marker = markers.get(projectId);
    if (marker && map) {
      map.panTo(marker.position);
      if (map.getZoom() < 7) map.setZoom(7);
    }
  }

  areaFilter.addEventListener("change", applyFilters);
  pillarFilter.addEventListener("change", applyFilters);
  cards.forEach(card => {
    card.addEventListener("click", () => {
      const project = projectById.get(card.dataset.projectId);
      if (project) selectProject(project);
    });
  });

  if (!projects.length) {
    const state = mapElement.dataset.dataState;
    showMapStatus(state === "database-migration-needed"
      ? "Run database/sql/add-public-impact-map.sql to prepare project profiles for the map."
      : state === "database-unavailable"
        ? "The project database is unavailable. Published project locations will appear when it reconnects."
        : "No published projects with reviewed public locations are available yet.");
    return;
  }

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

      if (projects.length > 1) map.fitBounds(bounds, 48);
      else {
        map.setCenter({ lat: Number(projects[0].latitude), lng: Number(projects[0].longitude) });
        map.setZoom(7);
      }
      applyFilters();
      statusElement.hidden = true;
    } catch (_error) {
      showMapStatus("The interactive map could not load. Project briefs and filters remain available.");
    }
  };

  const apiScript = document.createElement("script");
  apiScript.async = true;
  apiScript.src = "https://maps.googleapis.com/maps/api/js?key=" + encodeURIComponent(apiKey)
    + "&loading=async&libraries=marker&callback=initSRCImpactMap&v=weekly";
  apiScript.onerror = function () {
    showMapStatus("The Google Maps script could not load. Check your connection and API key configuration.");
  };
  document.head.append(apiScript);
})();
