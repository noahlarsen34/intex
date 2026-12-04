const publishForm = document.querySelector('[data-confirm-publish]');

publishForm?.addEventListener('submit', event => {
  const confirmed = window.confirm(
    'Publish the saved draft? This will replace the version visitors currently see.'
  );
  if (!confirmed) event.preventDefault();
});

const slot = document.querySelector("#photo-slot");
const photo = document.querySelector("#content-photo");
const errorMessage = document.querySelector("#photo-error");

slot?.addEventListener("change", () => {
  document.querySelector("#slot-preview").src = slot.selectedOptions[0].dataset.src;
  if (photo) photo.value = "";
  if (errorMessage) errorMessage.hidden = true;
});

// Keep one draft request below the proxy upload limit, including the text fields.
async function preparePhoto(file) {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const quality of [.88, .75, .6, .45]) {
    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
    if (blob && blob.size <= 850 * 1024) return new File([blob], "photo.jpg", { type: "image/jpeg" });
  }
  throw new Error("Image is too large.");
}

let preparedFile;
photo?.form.addEventListener("submit", async event => {
  const file = photo.files[0];
  if (!file || file === preparedFile) return;
  event.preventDefault();
  const submit = event.submitter || photo.form.querySelector('button[value="draft"]');
  if (submit.disabled) return;
  submit.disabled = true;
  errorMessage.hidden = true;
  try {
    const converted = await preparePhoto(file);
    if (photo.files[0] !== file) return;
    const transfer = new DataTransfer();
    transfer.items.add(converted);
    photo.files = transfer.files;
    preparedFile = photo.files[0];
    submit.disabled = false;
    photo.form.requestSubmit(submit);
  } catch {
    errorMessage.textContent = "This photo could not be prepared. Choose a smaller JPEG, PNG, or WebP.";
    errorMessage.hidden = false;
  } finally {
    submit.disabled = false;
  }
});
