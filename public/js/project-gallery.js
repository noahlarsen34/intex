document.querySelectorAll(".project-gallery-controls").forEach(controls => {
  const marquee = controls.querySelector(".project-gallery-marquee");
  const track = controls.querySelector(".project-gallery-track");
  const firstSet = track?.querySelector(".project-gallery-set:not([aria-hidden='true'])");
  if (!marquee || !track || !firstSet) return;

  controls.querySelectorAll("[data-gallery-direction]").forEach(button => {
    button.addEventListener("click", () => {
      const currentTransform = getComputedStyle(track).transform;
      const currentX = currentTransform === "none" ? 0 : new DOMMatrixReadOnly(currentTransform).m41;
      track.classList.remove("is-scrolling");
      track.classList.add("is-manual");

      const step = track.querySelector(".project-gallery-card")?.getBoundingClientRect().width + 16 || 280;
      const loopWidth = firstSet.getBoundingClientRect().width + 16;
      const minimumX = -loopWidth;
      const direction = button.dataset.galleryDirection === "left" ? 1 : -1;
      let nextX = currentX + direction * step;
      if (nextX > 0) nextX = minimumX;
      if (nextX < minimumX) nextX = 0;
      track.style.transform = `translateX(${nextX}px)`;
    });
  });
});
