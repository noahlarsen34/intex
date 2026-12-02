const publishForm = document.querySelector('[data-confirm-publish]');

publishForm?.addEventListener('submit', event => {
  const confirmed = window.confirm(
    'Publish the saved draft? This will replace the version visitors currently see.'
  );
  if (!confirmed) event.preventDefault();
});
