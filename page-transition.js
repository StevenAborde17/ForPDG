(function () {
  const transition = document.getElementById("transition");
  if (!transition) return;

  let isTransitioning = false;

  document.addEventListener("click", (event) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (!link || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;

    const destination = new URL(link.href, window.location.href);
    if (destination.origin !== window.location.origin || destination.pathname === window.location.pathname) {
      return;
    }

    event.preventDefault();
    if (isTransitioning) return;
    isTransitioning = true;
    transition.classList.add("transition-visible");
    const delay = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 1000;
    window.setTimeout(() => window.location.assign(destination.href), delay);
  });

  window.addEventListener("pageshow", (event) => {
    if (event.persisted) {
      isTransitioning = false;
      transition.classList.remove("transition-visible");
    }
  });
})();
