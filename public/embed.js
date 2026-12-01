/* SEO Studio audit widget: resizes the audit frame to fit its content. Safe to include more than once. */
(function () {
  if (window.__seoStudioEmbed) return;
  window.__seoStudioEmbed = true;
  window.addEventListener("message", function (event) {
    var data = event.data;
    if (!data || data.type !== "seo-studio-height" || typeof data.height !== "number") return;
    var frames = document.querySelectorAll("iframe[data-seo-studio]");
    for (var i = 0; i < frames.length; i++) {
      // Only the frame that sent the message is resized, and only if it really is our page.
      if (frames[i].contentWindow === event.source && frames[i].src.indexOf(event.origin) === 0) {
        frames[i].style.height = Math.min(Math.max(data.height, 320), 4000) + "px";
      }
    }
  });
})();
