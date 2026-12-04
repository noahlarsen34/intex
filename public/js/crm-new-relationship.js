const relationshipForm = document.querySelector("[data-new-relationship]");
if (relationshipForm) {
  // Shows relevant fields.
  function showRelevantFields() {
    const university = relationshipForm.elements.type.value === "University";
    const funding = relationshipForm.querySelector('input[name="support"][value="Funding"]').checked;
    for (const label of relationshipForm.querySelectorAll("[data-university-field], [data-funding-field]")) {
      label.hidden = label.hasAttribute("data-university-field") ? !university : !funding;
      label.querySelector("input, select").disabled = label.hidden;
    }
  }
  relationshipForm.addEventListener("change", showRelevantFields);
  showRelevantFields();
}
