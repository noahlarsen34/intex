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
  const consentMinorInput = form.querySelector("[data-consent-minor]");
  const guardianField = form.querySelector("[data-guardian-field]");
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
    entryType: typeInput,
    entryDate: form.elements.entryDate,
    peopleServed: form.elements.peopleServed,
    employeesCount: form.elements.employeesCount,
    hoursWorked: form.elements.hoursWorked,
    monthlyRevenue: form.elements.monthlyRevenue,
    fieldNote: form.elements.fieldNote,
    consentName: form.elements.consentName,
    consentDate: form.elements.consentDate,
    guardianName: form.elements.guardianName,
    consentScope: form.elements.consentScope
  };

  const setToday = () => {
    const now = new Date();
    const localDate = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    fields.entryDate.value = localDate;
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
    [fields.consentName, fields.consentDate, fields.consentScope].forEach(input => { input.required = consentNeeded; });
    guardianField.hidden = !consentMinorInput.checked;
    fields.guardianName.required = consentNeeded && consentMinorInput.checked;
    if (!consentNeeded) { consentInput.checked = false; consentMinorInput.checked = false; }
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
        if (fields.project.options.length > 1) fields.project.selectedIndex = 1;
        fields.entryType.value = "visit";
        fields.entryDate.value = "2026-11-30";
        showTypeFields();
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
    consentMinorInput.checked = Boolean(draft.consentIsMinor);
    showTypeFields();
    form.dataset.draftId = draft.id;
    form.querySelector(".report-save-button").textContent = "Save changes";
    message.textContent = "Draft opened. Your changes will be saved when you tap Save changes.";
    photoRestorePromise = restorePhoto(draft.id);
  };

  if (!fields.entryDate.value) setToday();
  typeInput.addEventListener("change", showTypeFields);
  consentMinorInput.addEventListener("change", updateConsent);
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

  const toDataUrl = (blob) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("The photo could not be prepared for upload."));
    reader.readAsDataURL(blob);
  });

  const submitEntry = async (draft, quiet = false) => {
    if (!navigator.onLine) {
      const queued = readDrafts().map(item => item.id === draft.id ? { ...item, queuedForSubmit: true } : item);
      writeDrafts(queued);
      if (!quiet) message.textContent = "Saved on this device. It will submit for review when a connection returns.";
      return false;
    }
    try {
      let photoData = "";
      if (!photoWasRemoved) {
        const photoBlob = (await getPhoto(draft.id))?.blob;
        if (photoBlob) photoData = await toDataUrl(photoBlob);
      }
      const response = await fetch("/field/entries", {
        method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...draft, photo: photoData, consentIsMinor: Boolean(draft.consentIsMinor) })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.ok !== true) {
        const error = new Error(result.error || "The entry could not be submitted.");
        error.retryable = response.status !== 400 && response.status !== 413;
        throw error;
      }
      writeDrafts(readDrafts().filter(item => item.id !== draft.id));
      await removePhoto(draft.id).catch(() => {});
      if (!quiet) {
        message.classList.remove("error");
        message.textContent = "Submitted for admin review. The approved entry will be used for public updates.";
        form.dataset.draftId = "";
        form.reset();
        savedPhotoExists = false; savedPhotoBytes = 0; compressedPhoto = null;
        photoPreview.hidden = true; photoImage.removeAttribute("src"); photoName.textContent = "";
        photoUploadText.textContent = "Add photo"; photoUploadText.parentElement.setAttribute("aria-label", "Add a photo");
        if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
        photoPreviewUrl = "";
        const cleanUrl = new URL(window.location.href); cleanUrl.searchParams.delete("draftId"); window.history.replaceState({}, "", cleanUrl);
        showTypeFields();
      }
      return true;
    } catch (error) {
      const queued = readDrafts().map(item => item.id === draft.id ? { ...item, queuedForSubmit: error.retryable !== false } : item);
      writeDrafts(queued);
      if (!quiet) {
        message.classList.add("error");
        message.textContent = error.retryable === false ? `${error.message} Your draft is saved on this device; correct the details and submit again.` : `${error.message} Your entry is saved on this device and will retry when connected.`;
      }
      return false;
    }
  };

  window.addEventListener("online", async () => {
    for (const queued of readDrafts().filter(item => item.queuedForSubmit)) await submitEntry(queued, true);
  });
  if (navigator.onLine) {
    for (const queued of readDrafts().filter(item => item.queuedForSubmit)) submitEntry(queued, true);
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (photoProcessing) {
      message.textContent = "Please wait while the photo is prepared.";
      return;
    }
    const selectedProject = fields.project.selectedOptions[0];
    const id = form.dataset.draftId || makeId();
    const saveButton = form.querySelector(".report-save-button");
    const submitButton = form.querySelector(".report-submit-button");
    saveButton.disabled = true;
    submitButton.disabled = true;
    saveButton.textContent = "Saving…";
    const draft = {
      id,
      project: fields.project.value,
      projectName: selectedProject.textContent.trim(),
      entryType: fields.entryType.value,
      entryDate: fields.entryDate.value,
      consent: consentInput.checked,
      consentIsMinor: consentMinorInput.checked,
      consentName: fields.consentName.value.trim(),
      consentDate: fields.consentDate.value,
      guardianName: fields.guardianName.value.trim(),
      consentScope: fields.consentScope.value,
      peopleServed: fields.peopleServed.value,
      employeesCount: fields.employeesCount.value,
      hoursWorked: fields.hoursWorked.value,
      monthlyRevenue: fields.monthlyRevenue.value,
      fieldNote: fields.fieldNote.value.trim(),
      title: entryTypeName(fields.entryType.value),
      updatedAt: new Date().toISOString()
    };
    const drafts = readDrafts().filter((item) => item.id !== id);
    draft.queuedForSubmit = false;
    drafts.unshift(draft);
    try {
      await photoRestorePromise;
      const photoBytes = photoWasRemoved ? 0 : (compressedPhoto?.size ?? savedPhotoBytes);
      const metadataBytes = photoBytes
        ? new TextEncoder().encode(JSON.stringify({ id, name: compressedPhoto?.name || "photo.jpg", type: "image/jpeg" })).length
        : 0;
      const totalBytes = new TextEncoder().encode(JSON.stringify(draft)).length + photoBytes + metadataBytes;
      if (totalBytes >= MAX_DRAFT_BYTES) {
        throw new Error("The entry is over the size limit.");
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
      saveButton.textContent = "Save changes";
      message.classList.remove("error");
      message.textContent = savedPhotoExists
        ? "Entry saved on this device with its photo. You can open it again from Home."
        : "Entry saved on this device. You can open it again from Home.";
      if (event.submitter?.value === "submit") {
        if (!form.reportValidity()) return;
        await submitEntry(draft);
      }
    } catch (error) {
      message.classList.add("error");
      message.textContent = error.message === "The entry is over the size limit."
        ? "This entry is over 1 MB. Please shorten the notes or choose a smaller photo."
        : "Could not save this entry. Please check your device storage and try again.";
      saveButton.textContent = form.dataset.draftId ? "Save changes" : "Save draft";
    } finally {
      saveButton.disabled = false;
      submitButton.disabled = false;
      updateConsent();
    }
  });
})();
