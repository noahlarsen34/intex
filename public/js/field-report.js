(() => {
  const MAX_PHOTO_BYTES = 850 * 1024;
  const MAX_PHOTO_EDGE = 1600;
  const MAX_DRAFT_BYTES = 1000000;
  const form = document.querySelector("[data-field-report-form]");
  if (!form || !window.fieldEntryDrafts) return;

  const { readDrafts, writeDrafts, makeId, entryTypeName, savePhoto, getPhoto, removePhoto } = window.fieldEntryDrafts;
  const typeInput = form.elements.entryType;
  const detailsSection = form.querySelector("[data-report-details]");
  const message = form.querySelector("[data-report-message]");
  const photoInput = form.querySelector("[data-entry-photo]");
  const photoUploadText = form.querySelector("[data-photo-upload-text]");
  const photoPreview = form.querySelector("[data-entry-photo-preview]");
  const photoImage = form.querySelector("[data-entry-photo-image]");
  const photoName = form.querySelector("[data-entry-photo-name]");
  const consentSection = form.querySelector("[data-entry-consent]");
  const consentInput = form.querySelector("[data-entry-consent-input]");
  const consentNameInput = form.querySelector("[data-consent-name]");
  const consentDateInput = form.querySelector("[data-consent-date]");
  const consentMinorInput = form.querySelector("[data-consent-minor]");
  const guardianField = form.querySelector("[data-guardian-field]");
  const guardianNameInput = form.querySelector("[data-guardian-name]");
  let savedPhotoExists = false;
  let savedPhotoBytes = 0;
  let photoWasRemoved = false;
  let photoPreviewUrl = "";
  let compressedPhoto = null;
  let photoProcessing = false;
  let photoProcessVersion = 0;
  let photoRestorePromise = Promise.resolve();
  const fields = {
    project: form.elements.project,
    pillar: form.elements.pillar,
    entryType: typeInput,
    entryDate: form.elements.entryDate,
    peopleServed: form.elements.peopleServed,
    employeesCount: form.elements.employeesCount,
    hoursWorked: form.elements.hoursWorked,
    monthlyRevenue: form.elements.monthlyRevenue,
    fieldNote: form.elements.fieldNote
  };

  const setToday = () => {
    const now = new Date();
    const localDate = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    fields.entryDate.value = localDate;
    if (consentDateInput && !consentDateInput.value) consentDateInput.value = localDate;
  };

  const encodeJpeg = (canvas, quality) => new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("The photo could not be compressed."));
        return;
      }
      if (blob.type !== "image/jpeg") {
        reject(new Error("JPEG compression is not available in this browser."));
        return;
      }
      resolve(blob);
    }, "image/jpeg", quality);
  });

  const compressPhoto = async (file) => {
    const bitmap = await createImageBitmap(file);
    try {
      const originalEdge = Math.max(bitmap.width, bitmap.height);
      if (file.type === "image/jpeg" && file.size <= MAX_PHOTO_BYTES && originalEdge <= MAX_PHOTO_EDGE) return file;

      const initialScale = Math.min(1, MAX_PHOTO_EDGE / originalEdge);
      let width = Math.max(1, Math.round(bitmap.width * initialScale));
      let height = Math.max(1, Math.round(bitmap.height * initialScale));
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Photo editing is not available in this browser.");

      while (Math.max(width, height) >= 480) {
        canvas.width = width;
        canvas.height = height;
        context.fillStyle = "#fff";
        context.fillRect(0, 0, width, height);
        context.drawImage(bitmap, 0, 0, width, height);

        for (const quality of [0.82, 0.74, 0.66, 0.58, 0.5]) {
          const blob = await encodeJpeg(canvas, quality);
          if (blob.size <= MAX_PHOTO_BYTES) {
            const baseName = file.name.replace(/\.[^.]+$/, "") || "field-photo";
            return new File([blob], `${baseName}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
          }
        }

        width = Math.floor(width * 0.85);
        height = Math.floor(height * 0.85);
      }

      throw new Error("This photo is still too large after compression.");
    } finally {
      bitmap.close();
    }
  };

  const formatSize = (bytes) => `${Math.max(1, Math.ceil(bytes / 1024))} KB`;

  const updateConsent = () => {
    const consentNeeded = typeInput.value === "story" || photoInput.files.length > 0 || savedPhotoExists;
    consentSection.hidden = !consentNeeded;
    consentInput.required = consentNeeded;
    consentNameInput.required = consentNeeded;
    consentDateInput.required = consentNeeded;
    guardianField.hidden = !consentNeeded || !consentMinorInput.checked;
    guardianNameInput.required = consentNeeded && consentMinorInput.checked;
    if (!consentNeeded) {
      consentInput.checked = false;
      consentNameInput.value = "";
      consentMinorInput.checked = false;
      guardianNameInput.value = "";
    }
  };

  const showPhoto = (blob, name) => {
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    photoPreviewUrl = URL.createObjectURL(blob);
    photoImage.src = photoPreviewUrl;
    photoName.textContent = `${name || "Saved photo"} · ${formatSize(blob.size)}`;
    photoUploadText.textContent = "Change photo";
    photoUploadText.parentElement.setAttribute("aria-label", "Change photo");
    photoPreview.hidden = false;
  };

  const showTypeFields = () => {
    const type = typeInput.value;
    detailsSection.hidden = !type;
    form.querySelectorAll("[data-report-field]").forEach((field) => {
      const visible = field.dataset.reportField === type.replaceAll(" ", "-");
      field.hidden = !visible;
      const input = field.querySelector("input");
      if (input) {
        input.required = visible;
        if (!visible) input.value = "";
      }
    });
    updateConsent();
  };

  const restorePhoto = async (id) => {
    const version = photoProcessVersion;
    try {
      const savedPhoto = await getPhoto(id);
      if (version !== photoProcessVersion) return;
      if (!savedPhoto) return;
      let photo = savedPhoto.blob;
      let name = savedPhoto.name;
      if (photo.size > MAX_PHOTO_BYTES || savedPhoto.type !== "image/jpeg") {
        photo = await compressPhoto(new File([photo], name || "field-photo", { type: savedPhoto.type || photo.type }));
        if (version !== photoProcessVersion) return;
        name = photo.name;
        await savePhoto(id, photo);
      }
      savedPhotoExists = true;
      savedPhotoBytes = photo.size;
      showPhoto(photo, name);
      updateConsent();
    } catch (_error) {
      message.textContent = "The saved photo could not be loaded on this device.";
      message.classList.add("error");
    }
  };

  const loadDraft = () => {
    const id = new URLSearchParams(window.location.search).get("draftId");
    if (!id) {
      if (new URLSearchParams(window.location.search).get("sample") === "construction-progress") {
        fields.project.value = "west-honiara-housing";
        fields.entryType.value = "visit";
        fields.entryDate.value = "2026-11-30";
        showTypeFields();
        fields.pillar.value = "Clean water & shelter";
        message.textContent = "Sample entry opened. Save it to keep an editable draft on this device.";
      }
      return;
    }
    const draft = readDrafts().find((item) => item.id === id);
    if (!draft) {
      message.textContent = "This draft is not available on this device. You can start a new entry below.";
      message.classList.add("error");
      return;
    }
    Object.entries(fields).forEach(([key, input]) => { input.value = draft[key] ?? ""; });
    consentInput.checked = Boolean(draft.consent);
    consentNameInput.value = draft.consentName || "";
    consentDateInput.value = draft.consentDate || "";
    consentMinorInput.checked = Boolean(draft.isMinor);
    guardianNameInput.value = draft.guardianName || "";
    showTypeFields();
    form.dataset.draftId = draft.id;
    form.querySelector(".report-save-button").textContent = "Save changes";
    message.textContent = "Draft opened. Your changes will be saved when you tap Save changes.";
    photoRestorePromise = restorePhoto(draft.id);
  };

  if (!fields.entryDate.value) setToday();
  typeInput.addEventListener("change", showTypeFields);
  photoInput.addEventListener("change", async () => {
    const file = photoInput.files[0];
    const isImage = file && (file.type.startsWith("image/") || /\.(jpe?g|png|gif|webp|bmp|heic|heif|avif)$/i.test(file.name));
    if (file && !isImage) {
      photoInput.value = "";
      message.textContent = "Please choose an image file.";
      message.classList.add("error");
      updateConsent();
      return;
    }
    if (file) {
      const version = ++photoProcessVersion;
      photoWasRemoved = false;
      compressedPhoto = null;
      photoProcessing = true;
      const saveButton = form.querySelector(".report-save-button");
      saveButton.disabled = true;
      message.classList.remove("error");
      message.textContent = "Preparing photo…";
      updateConsent();
      try {
        const readyPhoto = await compressPhoto(file);
        if (version !== photoProcessVersion) return;
        compressedPhoto = readyPhoto;
        showPhoto(readyPhoto, readyPhoto.name);
        message.textContent = `Photo ready · ${formatSize(readyPhoto.size)}. It will be saved with this entry.`;
      } catch (error) {
        if (version !== photoProcessVersion) return;
        photoInput.value = "";
        compressedPhoto = null;
        message.classList.add("error");
        message.textContent = error.message === "This photo is still too large after compression."
          ? "This photo is still too large after compression. Please choose a smaller photo."
          : "This photo could not be prepared. Please choose a JPG or PNG photo.";
        if (!savedPhotoExists) {
          photoPreview.hidden = true;
          photoImage.removeAttribute("src");
          photoName.textContent = "";
          photoUploadText.textContent = "Add photo";
          photoUploadText.parentElement.setAttribute("aria-label", "Add a photo");
          if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
          photoPreviewUrl = "";
        }
      } finally {
        if (version === photoProcessVersion) {
          photoProcessing = false;
          saveButton.disabled = false;
        }
      }
    }
    updateConsent();
  });
  form.querySelector("[data-remove-entry-photo]").addEventListener("click", () => {
    photoProcessVersion += 1;
    photoProcessing = false;
    compressedPhoto = null;
    form.querySelector(".report-save-button").disabled = false;
    photoInput.value = "";
    savedPhotoExists = false;
    savedPhotoBytes = 0;
    photoWasRemoved = true;
    photoPreview.hidden = true;
    photoImage.removeAttribute("src");
    photoName.textContent = "";
    photoUploadText.textContent = "Add photo";
    photoUploadText.parentElement.setAttribute("aria-label", "Add a photo");
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    photoPreviewUrl = "";
    updateConsent();
  });
  loadDraft();
  showTypeFields();

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (photoProcessing) { message.textContent = "Please wait while the photo is prepared."; return; }
    const submitting = event.submitter?.value === "submit_review";
    if (submitting && !form.reportValidity()) return;
    const selectedProject = fields.project.selectedOptions[0];
    const id = form.dataset.draftId || makeId();
    const saveButton = form.querySelector(".report-save-button");
    const submitButton = form.querySelector(".report-submit-button");
    const draft = {
      id, project: fields.project.value, pillar: fields.pillar.value,
      projectName: selectedProject?.textContent.trim() || "", entryType: fields.entryType.value,
      entryDate: fields.entryDate.value, consent: consentInput.checked,
      consentName: consentNameInput.value.trim(), consentDate: consentDateInput.value,
      isMinor: consentMinorInput.checked, guardianName: guardianNameInput.value.trim(),
      peopleServed: fields.peopleServed.value, employeesCount: fields.employeesCount.value,
      hoursWorked: fields.hoursWorked.value, monthlyRevenue: fields.monthlyRevenue.value,
      fieldNote: fields.fieldNote.value.trim(), title: entryTypeName(fields.entryType.value),
      updatedAt: new Date().toISOString()
    };
    const drafts = readDrafts().filter((item) => item.id !== id);
    drafts.unshift(draft);
    saveButton.disabled = true;
    submitButton.disabled = true;
    saveButton.textContent = submitting ? "Submitting…" : "Saving…";
    try {
      await photoRestorePromise;
      const photoBytes = photoWasRemoved ? 0 : (compressedPhoto?.size ?? savedPhotoBytes);
      const metadataBytes = photoBytes ? new TextEncoder().encode(JSON.stringify({ id, name: compressedPhoto?.name || "photo.jpg", type: "image/jpeg" })).length : 0;
      if (new TextEncoder().encode(JSON.stringify(draft)).length + photoBytes + metadataBytes >= MAX_DRAFT_BYTES) {
        throw new Error("The entry is over 1 MB. Please shorten the notes or choose a smaller photo.");
      }
      if (photoWasRemoved) await removePhoto(id);
      else if (compressedPhoto) await savePhoto(id, compressedPhoto);
      writeDrafts(drafts);
      form.dataset.draftId = id;
      savedPhotoExists = !photoWasRemoved && (Boolean(compressedPhoto) || savedPhotoExists);
      savedPhotoBytes = savedPhotoExists ? (compressedPhoto?.size ?? savedPhotoBytes) : 0;
      photoWasRemoved = false;
      const url = new URL(window.location.href);
      url.searchParams.set("draftId", id);
      window.history.replaceState({}, "", url);

      if (submitting) {
        const photoRecord = savedPhotoExists ? await getPhoto(id) : null;
        const photoData = photoRecord?.blob ? await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ""));
          reader.onerror = () => reject(new Error("The photo could not be prepared for upload."));
          reader.readAsDataURL(photoRecord.blob);
        }) : "";
        const response = await fetch("/field/entries", {
          method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            submissionId: id, projectId: fields.project.value, entryType: fields.entryType.value,
            entryDate: fields.entryDate.value, peopleServed: fields.peopleServed.value,
            employeesCount: fields.employeesCount.value, hoursWorked: fields.hoursWorked.value,
            monthlyRevenue: fields.monthlyRevenue.value, fieldNote: fields.fieldNote.value.trim(), photoData,
            consent: consentInput.checked, consentName: consentNameInput.value.trim(),
            consentDate: consentDateInput.value, isMinor: consentMinorInput.checked,
            guardianName: guardianNameInput.value.trim()
          })
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || result.ok !== true) throw new Error(result.error || "The entry could not be submitted.");
        writeDrafts(readDrafts().filter((item) => item.id !== id));
        if (savedPhotoExists) await removePhoto(id);
        message.classList.remove("error");
        message.textContent = `Entry #${result.entryId} was submitted for review.`;
        window.location.assign("/field/entries");
        return;
      }
      saveButton.textContent = "Save changes";
      message.classList.remove("error");
      message.textContent = savedPhotoExists
        ? "Entry saved on this device with its photo. You can open it again from Home."
        : "Entry saved on this device. You can open it again from Home.";
    } catch (error) {
      message.classList.add("error");
      message.textContent = error.message || "Could not save this entry. Please try again.";
      saveButton.textContent = form.dataset.draftId ? "Save changes" : "Save draft";
    } finally {
      saveButton.disabled = false;
      submitButton.disabled = false;
      updateConsent();
    }
  });
})();
