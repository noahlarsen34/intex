(() => {
  const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  const list = document.querySelector("#submission-list");
  const detail = document.querySelector("#review-detail");
  const projectFilter = document.querySelector("#project-filter");
  const canReview = document.querySelector("#review-main")?.dataset.canReview === "true";
  if (!list || !detail) return;

  let entries = [];
  let activeStatus = "pending";
  let selectedId = entries.find(entry => entry.status === activeStatus)?.id;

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
  const loadSelectedPhoto = async () => {
    const image = detail.querySelector(".real-entry-photo");
    const selectedEntry = entries.find(entry => entry.id === selectedId);
    if (!image || !selectedEntry?.hasPhoto) return;
    const placeholder = image.previousElementSibling;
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
  const postDecision = async (id, action, note = "") => {
    const response = await fetch(`/admin/field-review/${encodeURIComponent(id)}/decision`, {
      method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, note })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok !== true) throw new Error(data.error || "Could not save the review decision.");
    activeStatus = action === "approve" ? "approved" : action === "request_changes" ? "followup" : "pending";
    await loadServerEntries();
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
        <div class="submission-thumb ${entry.type.includes("Business") ? "thumb-business" : entry.type.includes("story") || entry.type.includes("Story") ? "thumb-home" : entry.type.includes("People") ? "thumb-school" : "thumb-water"}" aria-hidden="true">${entry.hasPhoto ? `<img src="/admin/field-review/${encodeURIComponent(entry.id)}/photo" alt="" loading="lazy">` : ""}<span>${esc(entry.label)}</span></div>
        <div class="submission-copy"><div class="submission-kicker"><span class="content-type">${esc(entry.type)}</span>${entry.consent ? `<span class="consent-status ${entry.consent === "Recorded" ? "consent-check" : "consent-missing"}">${esc(entry.consent === "Recorded" ? "Consent recorded" : "Consent needs checking")}</span>` : ""}</div>
          <h2>${esc(entry.title)}</h2><p class="submission-project">${esc(entry.project)}${entry.location ? ` <span>&middot;</span> ${esc(entry.location)}` : ""}</p><p class="submission-summary">${esc(entry.summary)}</p><div class="submission-meta"><span>Submitted by ${esc(entry.submittedBy)}</span><span>${esc(entry.submitted)}</span></div>
          ${entry.requestNote ? `<p class="followup-note"><strong>Changes requested:</strong> ${esc(entry.requestNote)}</p>` : ""}</div>
        <div class="submission-action"><span class="review-status ${entry.status === "followup" ? "status-attention" : ""}">${entry.status === "approved" ? "Approved" : entry.status === "followup" ? "Needs follow-up" : esc(entry.review)}</span><button class="button ${entry.id === selectedId ? "button-dark" : "button-outline"}" type="button" data-review="${esc(entry.id)}">${entry.status === "approved" ? "View approved entry" : "Review item"}</button></div>
      </article>`).join("") : `<div class="empty-review"><strong>No entries here yet</strong><p>When an item is ${activeStatus === "pending" ? "waiting for review" : activeStatus === "approved" ? "approved" : "marked for follow-up"}, it will appear in this tab.</p></div>`;
    const selected = entries.find(entry => entry.id === selectedId);
    detail.hidden = !selected;
    if (!selected) { detail.innerHTML = ""; return; }
    const fields = selected.fields.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join("");
    const isApproved = selected.status === "approved";
    detail.innerHTML = `<div class="detail-heading"><div><span class="eyebrow">${isApproved ? "APPROVED ENTRY" : selected.status === "followup" ? "FOLLOW-UP REQUESTED" : "SELECTED SUBMISSION"}</span><h2 id="detail-title">${esc(selected.title)}</h2><p>${esc(selected.project)} &middot; Submitted by ${esc(selected.submittedBy)} &middot; ${esc(selected.submitted)}</p></div><span class="detail-pending ${isApproved ? "approved-badge" : ""}">${isApproved ? "Approved" : selected.status === "followup" ? "Awaiting update" : "Awaiting your decision"}</span></div>
      <div class="detail-grid"><div class="detail-preview"><div class="preview-placeholder" role="img" aria-label="${selected.hasPhoto ? "Submitted photo loading" : "No photo submitted"}"><span>${esc(selected.label)} entry</span><small>${selected.hasPhoto ? "Loading submitted photo…" : "No photo was submitted"}</small></div><img class="real-entry-photo" alt="Photo submitted with this field entry" hidden><h3>${esc(selected.detailTitle)}</h3><p>${esc(selected.detail)}</p><dl class="metric-summary">${fields}</dl></div><aside class="consent-panel"><h3>${selected.consent ? "Consent check" : "Review checklist"}</h3><p class="consent-intro">${selected.consent ? "Confirm permission details before approving this item." : "Confirm the entry is accurate and belongs to this project."}</p><dl><div><dt>Project</dt><dd>${esc(selected.project)}</dd></div><div><dt>Entry type</dt><dd>${esc(selected.type)}</dd></div><div><dt>Recorded by</dt><dd>${esc(selected.submittedBy)}</dd></div>${fields}</dl></aside></div>
      ${isApproved ? `<div class="review-decision approved-decision"><p>This entry is approved and appears in the Approved tab.</p>${canReview ? `<div><button type="button" class="button button-outline" data-unapprove="${esc(selected.id)}">Return to review</button>${selected.consent === "Recorded" ? `<button type="button" class="button button-outline" data-withdraw="${esc(selected.id)}">Withdraw consent &amp; unpublish</button>` : ""}</div>` : ""}</div>` : canReview ? `<div class="review-decision"><p>Approval makes eligible data available to public reporting.</p><div><button type="button" class="button button-outline" data-show-request="${esc(selected.id)}">Request changes</button><button type="button" class="button button-approve" data-approve="${esc(selected.id)}">Approve entry</button></div></div><form class="request-form" data-request-form="${esc(selected.id)}" hidden><label for="request-note">What needs to be corrected or clarified?</label><textarea id="request-note" name="requestNote" rows="3" required maxlength="500" placeholder="Give the field worker a clear, specific note.">${esc(selected.requestNote)}</textarea><div><button type="button" class="button button-outline" data-cancel-request>Cancel</button><button type="submit" class="button button-dark">Send change request</button></div></form>` : "<div class=\"review-decision\"><p>Read-only access. An Admin or Editor can record the review decision.</p></div>"}`;
      <div class="detail-grid"><div class="detail-preview"><div class="review-photo-box"><div class="preview-placeholder" role="img" aria-label="${selected.hasPhoto ? "Submitted photo loading" : "No photo submitted"}"><span>${esc(selected.label)} entry</span><small>${selected.hasPhoto ? "Loading submitted photo…" : "No photo was submitted"}</small></div><img class="real-entry-photo" alt="Photo submitted with this field entry" hidden></div><h3>${esc(selected.detailTitle)}</h3><p>${esc(selected.detail)}</p><dl class="metric-summary">${fields}</dl></div><aside class="consent-panel"><h3>${selected.consent ? "Consent check" : "Review checklist"}</h3><p class="consent-intro">${selected.consent ? "Confirm permission details before approving this item." : "Confirm the entry is accurate and belongs to this project."}</p><dl><div><dt>Project</dt><dd>${esc(selected.project)}</dd></div><div><dt>Entry type</dt><dd>${esc(selected.type)}</dd></div><div><dt>Recorded by</dt><dd>${esc(selected.submittedBy)}</dd></div>${fields}</dl></aside></div>
      ${selected.consent === "Withdrawn" ? `<div class="review-decision"><p>Consent withdrawn. This photo is unavailable.</p>${canReview && selected.photoDeletionPending ? `<button type="button" class="button button-outline" data-retry-photo-delete="${esc(selected.id)}">Retry photo deletion</button>` : ""}</div>` : isApproved ? `<div class="review-decision approved-decision"><p>This entry is approved and appears in the Approved tab.</p>${canReview ? `<div><button type="button" class="button button-outline" data-unapprove="${esc(selected.id)}">Return to review</button>${selected.consent === "Recorded" ? `<button type="button" class="button button-outline" data-withdraw="${esc(selected.id)}">Withdraw consent &amp; unpublish</button>` : ""}</div>` : ""}</div>` : canReview ? `<div class="review-decision"><p>Approval makes eligible data available to public reporting.</p><div><button type="button" class="button button-outline" data-show-request="${esc(selected.id)}">Request changes</button><button type="button" class="button button-approve" data-approve="${esc(selected.id)}">Approve entry</button></div></div><form class="request-form" data-request-form="${esc(selected.id)}" hidden><label for="request-note">What needs to be corrected or clarified?</label><textarea id="request-note" name="requestNote" rows="3" required maxlength="500" placeholder="Give the field worker a clear, specific note.">${esc(selected.requestNote)}</textarea><div><button type="button" class="button button-outline" data-cancel-request>Cancel</button><button type="submit" class="button button-dark">Send change request</button></div></form>` : "<div class=\"review-decision\"><p>Read-only access. An Admin or Editor can record the review decision.</p></div>"}`;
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
    const retryDelete = event.target.closest("[data-retry-photo-delete]");
    if (approve) postDecision(approve.dataset.approve, "approve").catch(error => window.alert(error.message));
    if (change) { detail.querySelector(".request-form").hidden = false; detail.querySelector("#request-note").focus(); }
    if (cancel) { detail.querySelector(".request-form").hidden = true; }
    if (unapprove) postDecision(unapprove.dataset.unapprove, "return_to_review").catch(error => window.alert(error.message));
    if (retryDelete || (withdraw && window.confirm("Withdraw consent and remove this item from public display? This action will be recorded."))) {
      const button = retryDelete || withdraw;
      const id = button.dataset.retryPhotoDelete || button.dataset.withdraw;
      button.disabled = true;
      fetch(`/admin/field-review/${encodeURIComponent(id)}/withdraw-consent`, { method: "POST", credentials: "same-origin" })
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
    const form = event.target.closest("[data-request-form]"); if (!form) return; event.preventDefault();
    const note = new FormData(form).get("requestNote").trim();
    if (!note) return;
    postDecision(form.dataset.requestForm, "request_changes", note).catch(error => window.alert(error.message));
  });
  render();
  loadServerEntries().catch(error => {
    document.querySelector(".preview-disclaimer").textContent = "Live review queue unavailable.";
    list.innerHTML = `<div class="empty-review" role="alert"><strong>Could not load submissions</strong><p>${esc(error.message)} Check the database connection and run the field review workflow migration.</p></div>`;
  });
})();
