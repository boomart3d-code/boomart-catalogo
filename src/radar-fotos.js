const dialog = document.querySelector(".radar-editorial-dialog");
const triggers = [...document.querySelectorAll("[data-photo]")];
if (dialog && triggers.length) {
  const image = dialog.querySelector("img");
  const caption = dialog.querySelector("[data-photo-caption]");
  const position = dialog.querySelector("[data-photo-position]");
  let index = 0;
  let opener;
  function show(next) {
    index = (next + triggers.length) % triggers.length;
    const trigger = triggers[index];
    const source = trigger.querySelector("img");
    image.src = trigger.dataset.photo;
    image.alt = source.alt;
    caption.textContent = trigger.closest("figure").querySelector("figcaption")?.textContent || source.alt;
    position.textContent = `${index + 1} / ${triggers.length}`;
  }
  triggers.forEach((trigger, i) => trigger.addEventListener("click", () => {
    opener = trigger;
    show(i);
    dialog.showModal();
  }));
  dialog.querySelector("[data-photo-close]").addEventListener("click", () => dialog.close());
  dialog.querySelector("[data-photo-prev]").addEventListener("click", () => show(index - 1));
  dialog.querySelector("[data-photo-next]").addEventListener("click", () => show(index + 1));
  dialog.addEventListener("keydown", event => {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      show(index + (event.key === "ArrowRight" ? 1 : -1));
    }
  });
  dialog.addEventListener("click", event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  });
  dialog.addEventListener("close", () => opener?.focus());
}
