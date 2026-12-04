(() => {
  // Handles esc.
  const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  const list = document.querySelector("#submission-list");
  const detail = document.querySelector("#review-detail");
  const projectFilter = document.querySelector("#project-filter");
  const reviewData = document.querySelector("#review-main")?.dataset;
  const canReview = reviewData?.canReview === "true";
  const canManage = reviewData?.canManageEntries === "true";
  const reviewHeaders = { "X-Field-Review-Token": reviewData?.reviewToken || "" };
  if (!list || !detail) return;

  let entries = [];
  let activeStatus = "pending";
  let selectedId = entries.find(entry => entry.status === activeStatus)?.id;
  // Loads server entries.
  const loadServerEntries = async () => {
    const response = await fetch("/admin/field-review/data", { credentials: "same-origin" });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "The review queue could not be loaded.");
    if (!Array.isArray(data.entries)) throw new Error("The server returned an invalid review queue.");
    entries = data.entries;
    const knownProjects = new Set([...projectFilter.options].map(option => option.value));
    [...new Set(entries.map(entry => entry.project))].forEach(project => {
      if (!knownProjects.has(project)) {
        const option = document.createElement("option"); option.value = project; option.textContent = project; projectFilter.append(option);
      }
    });
    selectedId = entries.some(entry => entry.id === selectedId && entry.status === activeStatus)
      ? selectedId : entries.find(entry => entry.status === activeStatus)?.id;
    document.querySelector(".preview-disclaimer").textContent = "Live database records. Review decisions are recorded in the admin audit log.";
    render();
    loadSelectedPhoto();
  };
  // Loads selected photo.
  const loadSelectedPhoto = async () => {
    const image = detail.querySelector(".real-entry-photo");
    const selectedEntry = entries.find(entry => entry.id === selectedId);
    if (!image || !selectedEntry?.hasPhoto) return;
    const placeholder = image.previousElementSibling;
    // Shows photo error.
    const showPhotoError = () => {
      if (!image.isConnected) return;
      placeholder.setAttribute("aria-label", "Submitted photo could not be loaded");
      const caption = placeholder.querySelector("small");
      if (caption) caption.textContent = "The submitted photo could not be loaded. Refresh the page to retry.";
    };
    try {
      const response = await fetch(`/admin/field-review/${encodeURIComponent(selectedId)}`, { credentials: "same-origin" });
      if (!response.ok) { showPhotoError(); return; }
      const data = await response.json();
      if (!image.isConnected) return;
      if (!data.photo) { showPhotoError(); return; }
      image.addEventListener("load", () => {
        image.hidden = false;
        placeholder.hidden = true;
      }, { once: true });
      image.addEventListener("error", showPhotoError, { once: true });
      image.src = data.photo;
    } catch { showPhotoError(); }
  };
  const postDecision = async (id, action) => {
    const response = await fetch(`/admin/field-review/${encodeURIComponent(id)}/decision`, {
      method: "POST", credentials: "same-origin",
      headers: { ...reviewHeaders, "Content-Type": "application/json" }, body: JSON.stringify({ action })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok !== true) throw new Error(data.error || "Could not save the review decision.");
    activeStatus = action === "approve" ? "approved" : "pending";
    await loadServerEntries();
  };
  const manageEntry = async (id, operation, values) => {
    const response = await fetch(`/admin/field-review/${encodeURIComponent(id)}/${operation}`, {
      method: "POST", credentials: "same-origin",
      headers: { ...reviewHeaders, "Content-Type": "application/json" },
      body: JSON.stringify(values || {})
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok !== true) throw new Error(data.error || "Could not update the field entry.");
    await loadServerEntries();
  };
  // Handles current items.
  const currentItems = () => entries.filter(entry => entry.status === activeStatus && (!projectFilter.value || entry.project === projectFilter.value));
  // Handles render.
  const render = () => {
    document.querySelectorAll(".review-tab").forEach(tab => {
      const selected = tab.dataset.status === activeStatus;
      tab.classList.toggle("active", selected); tab.setAttribute("aria-pressed", String(selected));
      tab.querySelector("[data-count]").textContent = entries.filter(entry => entry.status === tab.dataset.status).length;
    });
    const visible = currentItems();
    const queueLabel = { pending: "items to review", approved: "approved", followup: "need follow-up" }[activeStatus];
    document.querySelector("#queue-count").innerHTML = `<strong>${visible.length}</strong> ${queueLabel}`;
    if (!visible.some(entry => entry.id === selectedId)) selectedId = visible[0]?.id;
    list.innerHTML = visible.length ? visible.map(entry => `
      <article class="submission-card ${entry.id === selectedId ? "selected" : ""}" id="submission-${esc(entry.id)}">
        <div class="submission-thumb ${entry.type.includes("Business") ? "thumb-business" : entry.type.includes("story") || entry.type.includes("Story") ? "thumb-home" : entry.type.includes("People") ? "thumb-school" : "thumb-water"}" aria-hidden="true">${entry.hasPhoto ? `<img src="/admin/field-review/${encodeURIComponent(entry.id)}/photo" alt="" loading="lazy">` : ""}<span>${esc(entry.label)}</span></div>
        <div class="submission-copy"><div class="submission-kicker"><span class="content-type">${esc(entry.type)}</span>${entry.consent ? `<span class="consent-status ${entry.consent === "Recorded" ? "consent-check" : "consent-missing"}">${esc(entry.consent === "Recorded" ? "Consent recorded" : "Consent needs checking")}</span>` : ""}</div>
          <h2>${esc(entry.title)}</h2><p class="submission-project">${esc(entry.project)}${entry.location ? ` <span>&middot;</span> ${esc(entry.location)}` : ""}</p><p class="submission-summary">${esc(entry.summary)}</p><div class="submission-meta"><span>Submitted by ${esc(entry.submittedBy)}</span><span>${esc(entry.submitted)}</span></div>
          ${entry.requestNote ? `<p class="followup-note"><strong>Review note:</strong> ${esc(entry.requestNote)}</p>` : ""}</div>
        <div class="submission-action"><span class="review-status ${entry.status === "followup" ? "status-attention" : ""}">${entry.status === "approved" ? "Approved" : entry.status === "followup" ? "Needs follow-up" : esc(entry.review)}</span><button class="button ${entry.id === selectedId ? "button-dark" : "button-outline"}" type="button" data-review="${esc(entry.id)}">${entry.status === "approved" ? "View approved entry" : "Review item"}</button></div>
      </article>`).join("") : `<div class="empty-review"><strong>No entries here yet</strong><p>When an item is ${activeStatus === "pending" ? "waiting for review" : activeStatus === "approved" ? "approved" : "marked for follow-up"}, it will appear in this tab.</p></div>`;
    const selected = entries.find(entry => entry.id === selectedId);
    detail.hidden = !selected;
    if (!selected) { detail.innerHTML = ""; return; }
    const consentLabels = ["Consent given by", "Consent date", "Minor pictured or quoted", "Guardian", "Permission covers"];
    const entryFields = selected.fields
      .filter(([label]) => !consentLabels.includes(label))
      .map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join("");
    const consentDetails = selected.fields
      .filter(([label]) => consentLabels.includes(label))
      .map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join("");
    const isApproved = selected.status === "approved";
    const isWithdrawn = selected.consent === "Withdrawn";
    const managementButtons = canManage ? `${!isWithdrawn ? '<button type="button" class="button button-outline" data-edit-entry>Edit entry</button>' : ""}<button type="button" class="button button-outline entry-delete-button" data-delete-entry="${esc(selected.id)}">Delete entry</button>` : "";
    detail.innerHTML = `<div class="detail-heading"><div><span class="eyebrow">${isApproved ? "APPROVED ENTRY" : selected.status === "followup" ? "FOLLOW-UP ENTRY" : "SELECTED SUBMISSION"}</span><h2 id="detail-title">${esc(selected.title)}</h2><p>${esc(selected.project)} &middot; Submitted by ${esc(selected.submittedBy)} &middot; ${esc(selected.submitted)}</p></div><span class="detail-pending ${isApproved ? "approved-badge" : ""}">${isApproved ? "Approved" : selected.status === "followup" ? "Needs follow-up" : "Awaiting your decision"}</span></div>
      <div class="detail-grid"><div class="detail-preview"><div class="review-photo-box"><div class="preview-placeholder" role="img" aria-label="${selected.hasPhoto ? "Submitted photo loading" : "No photo submitted"}"><span>${esc(selected.label)} entry</span><small>${selected.hasPhoto ? "Loading submitted photo…" : "No photo was submitted"}</small></div><img class="real-entry-photo" alt="Photo submitted with this field entry" hidden></div><h3>${esc(selected.detailTitle)}</h3><p>${esc(selected.detail)}</p><dl class="metric-summary">${entryFields}</dl></div><aside class="consent-panel ${consentDetails ? "has-consent-details" : ""}"><h3>${consentDetails ? "Consent details" : "Review checklist"}</h3><p class="consent-intro">${consentDetails ? "Check who gave permission, when it was recorded, and what it covers." : "Confirm the entry is accurate and belongs to this project."}</p>${consentDetails ? `<dl>${consentDetails}</dl>` : ""}</aside>
      <div class="review-detail-actions">
      ${isWithdrawn ? `<div class="review-decision"><p>Consent withdrawn. This photo is unavailable.</p>${canReview && selected.photoDeletionPending ? `<button type="button" class="button button-outline" data-retry-photo-delete="${esc(selected.id)}">Retry photo deletion</button>` : ""}</div>` : isApproved ? `<div class="review-decision approved-decision entry-management"><p>This entry is approved.</p>${canReview ? `<div><button type="button" class="button button-outline" data-unapprove="${esc(selected.id)}">Return to review</button>${selected.consent === "Recorded" ? `<button type="button" class="button button-outline" data-withdraw="${esc(selected.id)}">Withdraw consent &amp; unpublish</button>` : ""}${managementButtons}</div>` : ""}</div>` : canReview ? `<div class="review-decision entry-management"><p>Approval makes eligible data available to public reporting.</p><div>${managementButtons}<button type="button" class="button button-approve" data-approve="${esc(selected.id)}">Approve entry</button></div></div>` : "<div class=\"review-decision\"><p>Read-only access. An Admin or Editor can record the review decision.</p></div>"}

      ${canManage && isWithdrawn ? `<div class="review-decision entry-management"><p>Manage this field entry</p><div>${managementButtons}</div></div>` : ""}
      ${canManage && selected.consent !== "Withdrawn" ? `<form class="request-form entry-edit-form" data-entry-edit="${esc(selected.id)}" hidden>
        <h3>Edit entry</h3>
        ${isApproved ? "<p>Saving updates the approved entry and any public figures that use it.</p>" : ""}
        <label>Activity date<input name="activityDate" type="date" required value="${esc(selected.activityDate)}"></label>
        <label>People served<input name="peopleServed" type="number" min="0" step="1" value="${esc(selected.peopleServed)}"></label>
        <label>Employees<input name="employeesCount" type="number" min="0" step="1" value="${esc(selected.employeesCount)}"></label>
        <label>Hours worked<input name="hoursWorked" type="number" min="0" step="0.01" value="${esc(selected.hoursWorked)}"></label>
        <label>Monthly revenue (SBD)<input name="monthlyRevenue" type="number" min="0" step="0.01" value="${esc(selected.monthlyRevenue)}"></label>
        <label>Entry notes<textarea name="fieldNote" rows="4" maxlength="10000">${esc(selected.fieldNote)}</textarea></label>
        <div><button type="button" class="button button-outline" data-cancel-edit>Cancel</button><button type="submit" class="button button-dark">Save changes</button></div>
      </form>` : ""}
      </div></div>`;
  };

  document.querySelectorAll(".review-tab").forEach(tab => tab.addEventListener("click", () => { activeStatus = tab.dataset.status; selectedId = entries.find(entry => entry.status === activeStatus && (!projectFilter.value || entry.project === projectFilter.value))?.id; render(); loadSelectedPhoto(); }));
  projectFilter.addEventListener("change", () => { render(); loadSelectedPhoto(); });
  list.addEventListener("click", event => { const button = event.target.closest("[data-review]"); if (!button) return; selectedId = button.dataset.review; render(); loadSelectedPhoto(); detail.scrollIntoView({ behavior: "smooth", block: "start" }); });
  detail.addEventListener("click", event => {
    const approve = event.target.closest("[data-approve]");
    const edit = event.target.closest("[data-edit-entry]");
    const cancel = event.target.closest("[data-cancel-edit]");
    const remove = event.target.closest("[data-delete-entry]");
    const unapprove = event.target.closest("[data-unapprove]");
    const withdraw = event.target.closest("[data-withdraw]");
    const retryDelete = event.target.closest("[data-retry-photo-delete]");
    if (approve) postDecision(approve.dataset.approve, "approve").catch(error => window.alert(error.message));
    if (edit) {
      const form = detail.querySelector("[data-entry-edit]");
      form.hidden = false;
      form.elements.activityDate.focus();
    }
    if (cancel) {
      const form = detail.querySelector("[data-entry-edit]");
      form.reset();
      form.hidden = true;
      detail.querySelector("[data-edit-entry]").focus();
    }
    if (remove && window.confirm("Delete this field entry? It will be removed from the review queue, Field App, and public reporting.")) {
      remove.disabled = true;
      manageEntry(remove.dataset.deleteEntry, "delete")
        .catch(error => window.alert(error.message))
        .finally(() => { remove.disabled = false; });
    }
    if (unapprove) postDecision(unapprove.dataset.unapprove, "return_to_review").catch(error => window.alert(error.message));
    if (retryDelete || (withdraw && window.confirm("Withdraw consent and remove this item from public display? This action will be recorded."))) {
      const button = retryDelete || withdraw;
      const id = button.dataset.retryPhotoDelete || button.dataset.withdraw;
      button.disabled = true;
      fetch(`/admin/field-review/${encodeURIComponent(id)}/withdraw-consent`, {
        method: "POST", credentials: "same-origin", headers: reviewHeaders
      })
        .then(async response => {
          const data = await response.json().catch(() => ({}));
          if (!response.ok || data.ok !== true) throw new Error(data.error || "Could not withdraw consent.");
          activeStatus = "followup";
          await loadServerEntries();
          if (data.deletionPending) window.alert("Access is revoked. Photo deletion is still pending and can be retried from this entry.");
        })
        .catch(error => window.alert(error.message))
        .finally(() => { button.disabled = false; });
    }
  });
  detail.addEventListener("submit", event => {
    const form = event.target.closest("[data-entry-edit]");
    if (!form) return;
    event.preventDefault();
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    manageEntry(form.dataset.entryEdit, "edit", Object.fromEntries(new FormData(form)))
      .catch(error => window.alert(error.message))
      .finally(() => { button.disabled = false; });
  });
  render();
  loadServerEntries().catch(error => {
    document.querySelector(".preview-disclaimer").textContent = "Live review queue unavailable.";
    list.innerHTML = `<div class="empty-review" role="alert"><strong>Could not load submissions</strong><p>${esc(error.message)}</p></div>`;
  });
})();
