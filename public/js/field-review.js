(() => {
  const storageKey = "srca-field-review-demo-v1";
  const initialEntries = [
    { id: "visit-water", type: "Project visit", label: "VISIT", project: "White River Water", location: "White River", title: "Water point maintenance check", summary: "Routine visit; pump and collection area reported in good condition.", submittedBy: "Mara T.", submitted: "Today, 9:40 AM", review: "Ready to review", detailTitle: "Visit details", detail: "Staff report that the pump and surrounding collection area are in good condition. No immediate repairs were noted.", fields: [["Visit date", "2 December 2026"], ["People served", "Not reported"], ["Location", "White River"]] },
    { id: "people-school", type: "People served", label: "PEOPLE", project: "Learning Together", location: "Honiara", title: "School supply delivery", summary: "Field report records 28 students reached during the latest delivery.", submittedBy: "Lina R.", submitted: "Today, 8:15 AM", review: "Ready to review", detailTitle: "People served", detail: "The entry reports students reached during a school supply delivery.", fields: [["Entry date", "2 December 2026"], ["People served", "28"], ["Project", "Learning Together"]] },
    { id: "metrics-tailoring", type: "Business metrics", label: "METRICS", project: "Women in Business", location: "Honiara", title: "Monthly tailoring cooperative update", summary: "Employees, hours worked, and monthly revenue submitted for review.", submittedBy: "Jonah K.", submitted: "Yesterday, 4:02 PM", review: "Check figures", detailTitle: "Business metrics", detail: "Monthly operating figures submitted for the tailoring cooperative.", fields: [["Employees", "6"], ["Hours worked", "412"], ["Monthly revenue", "SBD 8,400"]] },
    { id: "story-home", type: "Photo + story", label: "PHOTO", project: "West Honiara Housing", location: "West Honiara", title: "A safer place to call home", summary: "A family shares what has changed since their home was repaired.", submittedBy: "Mara T.", submitted: "Yesterday, 2:24 PM", review: "Consent to verify", consent: "Recorded", detailTitle: "Story preview", detail: "A community member describes how the completed home repair has improved daily life. Sample copy for layout review.", fields: [["Consent given by", "Adult participant"], ["Consent date", "1 December 2026"], ["Minor pictured", "No"], ["Public use permission", "Recorded"]] },
    { id: "visit-housing", type: "Project visit", label: "VISIT", project: "West Honiara Housing", location: "West Honiara", title: "Housing repair progress", summary: "Visit notes describe completed roof repairs and remaining work.", submittedBy: "Mara T.", submitted: "Yesterday, 10:30 AM", review: "Ready to review", detailTitle: "Visit details", detail: "Field staff documented completed roof repairs and identified remaining work for the next visit.", fields: [["Visit date", "1 December 2026"], ["Project status", "In progress"], ["Location", "West Honiara"]] },
    { id: "story-skills", type: "Community story", label: "STORY", project: "Women in Business", location: "Honiara", title: "Building skills through local work", summary: "A short profile about learning tailoring skills through paid work.", submittedBy: "Jonah K.", submitted: "Yesterday, 9:02 AM", review: "Consent incomplete", consent: "Needs checking", detailTitle: "Story preview", detail: "A participant describes building tailoring skills through paid work. Sample copy for layout review.", fields: [["Consent given by", "Not recorded"], ["Consent date", "Not recorded"], ["Minor pictured", "Unknown"], ["Public use permission", "Needs confirmation"]] }
  ];
  const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  const list = document.querySelector("#submission-list");
  const detail = document.querySelector("#review-detail");
  const projectFilter = document.querySelector("#project-filter");
  const canReview = document.querySelector("#review-main")?.dataset.canReview === "true";
  if (!list || !detail) return;

  let entries = initialEntries.map(entry => ({ ...entry, status: "pending", requestNote: "" }));
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || "{}");
    entries = entries.map(entry => ({ ...entry, ...(saved[entry.id] || {}) }));
  } catch { /* Keep the sample queue usable when browser storage is unavailable. */ }
  let activeStatus = "pending";
  let serverMode = false;
  let selectedId = entries.find(entry => entry.status === activeStatus)?.id;

  [...new Set(entries.map(entry => entry.project))].forEach(project => {
    const option = document.createElement("option"); option.value = project; option.textContent = project; projectFilter.append(option);
  });

  const save = () => {
    try { localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(entries.map(({ id, status, requestNote }) => [id, { status, requestNote }])))); }
    catch { /* The current view still updates if storage is disabled. */ }
  };
  const loadServerEntries = async () => {
    try {
      const response = await fetch("/admin/field-review/data", { credentials: "same-origin" });
      if (!response.ok) return;
      const data = await response.json();
      if (!Array.isArray(data.entries)) return;
      entries = data.entries;
      serverMode = true;
      const knownProjects = new Set([...projectFilter.options].map(option => option.value));
      [...new Set(entries.map(entry => entry.project))].forEach(project => {
        if (!knownProjects.has(project)) { const option = document.createElement("option"); option.value = project; option.textContent = project; projectFilter.append(option); }
      });
      selectedId = entries.some(entry => entry.id === selectedId && entry.status === activeStatus)
        ? selectedId : entries.find(entry => entry.status === activeStatus)?.id;
      document.querySelector(".preview-disclaimer").textContent = "Live database records · Review decisions are recorded in the admin audit log.";
      render();
      loadSelectedPhoto();
    } catch { /* Keep the sample queue available until the database is connected. */ }
  };
  const loadSelectedPhoto = async () => {
    if (!serverMode || !selectedId) return;
    try {
      const response = await fetch(`/admin/field-review/${encodeURIComponent(selectedId)}`, { credentials: "same-origin" });
      if (!response.ok) return;
      const data = await response.json();
      const image = detail.querySelector(".real-entry-photo");
      if (image && data.photo) { image.src = data.photo; image.hidden = false; detail.querySelector(".preview-placeholder").hidden = true; }
    } catch { /* Entry text remains reviewable if a photo cannot load. */ }
  };
  const postDecision = async (id, action, note = "") => {
    const response = await fetch(`/admin/field-review/${encodeURIComponent(id)}/decision`, {
      method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, note })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok !== true) throw new Error(data.error || "Could not save the review decision. Sign in again if your session has expired.");
    activeStatus = action === "approve" ? "approved" : action === "request_changes" ? "followup" : "pending";
    await loadServerEntries();
    loadSelectedPhoto();
  };
  const currentItems = () => entries.filter(entry => entry.status === activeStatus && (!projectFilter.value || entry.project === projectFilter.value));
  const render = () => {
    document.querySelectorAll(".review-tab").forEach(tab => {
      const selected = tab.dataset.status === activeStatus;
      tab.classList.toggle("active", selected); tab.setAttribute("aria-pressed", String(selected));
      tab.querySelector("[data-count]").textContent = entries.filter(entry => entry.status === tab.dataset.status).length;
    });
    const pendingCount = entries.filter(entry => entry.status === "pending").length;
    document.querySelector("#queue-count").innerHTML = `<strong>${pendingCount}</strong> items to review`;
    const visible = currentItems();
    if (!visible.some(entry => entry.id === selectedId)) selectedId = visible[0]?.id;
    list.innerHTML = visible.length ? visible.map(entry => `
      <article class="submission-card ${entry.id === selectedId ? "selected" : ""}" id="submission-${esc(entry.id)}">
        <div class="submission-thumb ${entry.type.includes("Business") ? "thumb-business" : entry.type.includes("story") || entry.type.includes("Story") ? "thumb-home" : entry.type.includes("People") ? "thumb-school" : "thumb-water"}" aria-hidden="true"><span>${esc(entry.label)}</span></div>
        <div class="submission-copy"><div class="submission-kicker"><span class="content-type">${esc(entry.type)}</span>${entry.consent ? `<span class="consent-status ${entry.consent === "Recorded" ? "consent-check" : "consent-missing"}">${esc(entry.consent === "Recorded" ? "Consent recorded" : entry.consent === "Withdrawn" ? "Consent withdrawn" : "Consent needs checking")}</span>` : ""}</div>
          <h2>${esc(entry.title)}</h2><p class="submission-project">${esc(entry.project)} ${entry.location ? `<span>&middot;</span> ${esc(entry.location)}` : ""}</p><p class="submission-summary">${esc(entry.summary)}</p><div class="submission-meta"><span>Submitted by ${esc(entry.submittedBy)}</span><span>${esc(entry.submitted)}</span></div>
          ${entry.requestNote ? `<p class="followup-note"><strong>Changes requested:</strong> ${esc(entry.requestNote)}</p>` : ""}</div>
        <div class="submission-action"><span class="review-status ${entry.status === "followup" ? "status-attention" : ""}">${entry.status === "approved" ? "Approved" : entry.status === "followup" ? "Needs follow-up" : esc(entry.review)}</span><button class="button ${entry.id === selectedId ? "button-dark" : "button-outline"}" type="button" data-review="${esc(entry.id)}">${entry.status === "approved" ? "View approved entry" : "Review item"}</button></div>
      </article>`).join("") : `<div class="empty-review"><strong>No entries here yet</strong><p>When an item is ${activeStatus === "pending" ? "waiting for review" : activeStatus === "approved" ? "approved" : "marked for follow-up"}, it will appear in this tab.</p></div>`;
    const selected = entries.find(entry => entry.id === selectedId);
    detail.hidden = !selected;
    if (!selected) { detail.innerHTML = ""; return; }
    const fields = selected.fields.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join("");
    const isApproved = selected.status === "approved";
    detail.innerHTML = `<div class="detail-heading"><div><span class="eyebrow">${isApproved ? "APPROVED ENTRY" : selected.status === "followup" ? "FOLLOW-UP REQUESTED" : "SELECTED SUBMISSION"}</span><h2 id="detail-title">${esc(selected.title)}</h2><p>${esc(selected.project)} &middot; Submitted by ${esc(selected.submittedBy)} &middot; ${esc(selected.submitted)}</p></div><span class="detail-pending ${isApproved ? "approved-badge" : ""}">${isApproved ? "Approved" : selected.status === "followup" ? "Awaiting update" : "Awaiting your decision"}</span></div>
      <div class="detail-grid"><div class="detail-preview"><div class="preview-placeholder" role="img" aria-label="Placeholder for field entry attachment"><span>${esc(selected.label)} entry</span><small>Photos and supporting files will appear here</small></div><img class="real-entry-photo" alt="Photo submitted with this field entry" hidden><h3>${esc(selected.detailTitle)}</h3><p>${esc(selected.detail)}</p><dl class="metric-summary">${fields}</dl></div><aside class="consent-panel"><h3>${selected.consent ? "Consent check" : "Review checklist"}</h3><p class="consent-intro">${selected.consent ? "Confirm permission details before approving this item." : "Confirm the entry is accurate and belongs to this project."}</p><dl><div><dt>Project</dt><dd>${esc(selected.project)}</dd></div><div><dt>Entry type</dt><dd>${esc(selected.type)}</dd></div><div><dt>Recorded by</dt><dd>${esc(selected.submittedBy)}</dd></div>${fields}</dl></aside></div>
      ${isApproved ? `<div class="review-decision approved-decision"><p>This entry is approved and appears in the Approved tab.</p>${canReview ? `<div><button type="button" class="button button-outline" data-unapprove="${esc(selected.id)}">Return to review</button>${selected.consent === "Recorded" ? `<button type="button" class="button button-outline" data-withdraw="${esc(selected.id)}">Withdraw consent &amp; unpublish</button>` : ""}</div>` : ""}</div>` : canReview ? `<div class="review-decision"><p>Approval makes eligible data available to public reporting.</p><div><button type="button" class="button button-outline" data-show-request="${esc(selected.id)}">Request changes</button><button type="button" class="button button-approve" data-approve="${esc(selected.id)}">Approve entry</button></div></div><form class="request-form" data-request-form="${esc(selected.id)}" hidden><label for="request-note">What needs to be corrected or clarified?</label><textarea id="request-note" name="requestNote" rows="3" required maxlength="500" placeholder="Give the field worker a clear, specific note.">${esc(selected.requestNote)}</textarea><div><button type="button" class="button button-outline" data-cancel-request>Cancel</button><button type="submit" class="button button-dark">Send change request</button></div></form>` : "<div class=\"review-decision\"><p>Read-only access. An Admin or Editor can record the review decision.</p></div>"}`;
  };

  document.querySelectorAll(".review-tab").forEach(tab => tab.addEventListener("click", () => { activeStatus = tab.dataset.status; selectedId = entries.find(entry => entry.status === activeStatus && (!projectFilter.value || entry.project === projectFilter.value))?.id; render(); loadSelectedPhoto(); }));
  projectFilter.addEventListener("change", () => { render(); loadSelectedPhoto(); });
  list.addEventListener("click", event => { const button = event.target.closest("[data-review]"); if (!button) return; selectedId = button.dataset.review; render(); loadSelectedPhoto(); detail.scrollIntoView({ behavior: "smooth", block: "start" }); });
  detail.addEventListener("click", event => {
    const approve = event.target.closest("[data-approve]");
    const change = event.target.closest("[data-show-request]");
    const cancel = event.target.closest("[data-cancel-request]");
    const unapprove = event.target.closest("[data-unapprove]");
    const withdraw = event.target.closest("[data-withdraw]");
    if (approve) { const entry = entries.find(item => item.id === approve.dataset.approve); if (serverMode) { postDecision(entry.id, "approve").catch(error => window.alert(error.message)); } else { entry.status = "approved"; entry.requestNote = ""; save(); activeStatus = "approved"; render(); } }
    if (change) { detail.querySelector(".request-form").hidden = false; detail.querySelector("#request-note").focus(); }
    if (cancel) { detail.querySelector(".request-form").hidden = true; }
    if (unapprove) { const entry = entries.find(item => item.id === unapprove.dataset.unapprove); if (serverMode) { postDecision(entry.id, "return_to_review").catch(error => window.alert(error.message)); } else { entry.status = "pending"; save(); activeStatus = "pending"; render(); } }
    if (withdraw && window.confirm("Withdraw this consent and remove the item from public display? This action will be recorded.")) {
      if (!serverMode) {
        const entry = entries.find(item => item.id === withdraw.dataset.withdraw); entry.status = "followup"; entry.consent = "Withdrawn"; entry.requestNote = "Consent withdrawn; removed from public display."; save(); activeStatus = "followup"; render();
      } else {
        fetch(`/admin/field-review/${encodeURIComponent(withdraw.dataset.withdraw)}/withdraw-consent`, { method: "POST", credentials: "same-origin" })
          .then(async response => { const data = await response.json().catch(() => ({})); if (!response.ok || data.ok !== true) throw new Error(data.error || "Could not withdraw consent. Sign in again if your session has expired."); activeStatus = "followup"; await loadServerEntries(); })
          .catch(error => window.alert(error.message));
      }
    }
  });
  detail.addEventListener("submit", event => {
    const form = event.target.closest("[data-request-form]"); if (!form) return; event.preventDefault();
    const entry = entries.find(item => item.id === form.dataset.requestForm); const note = new FormData(form).get("requestNote").trim();
    if (!note) return;
    if (serverMode) { postDecision(entry.id, "request_changes", note).catch(error => window.alert(error.message)); }
    else { entry.status = "followup"; entry.requestNote = note; save(); activeStatus = "followup"; selectedId = entry.id; render(); }
  });
  render();
  loadServerEntries();
})();
