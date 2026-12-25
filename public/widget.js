// Adds a "Contact support" button that opens a company's request form in a
// frame. The settings of a workspace show the tag to paste.
(() => {
  const script = document.currentScript;
  const { workspace } = script.dataset;
  if (!workspace) {
    console.error("widget.js: the script tag needs data-workspace.");
    return;
  }
  const address = new URL(
    `/embed/${encodeURIComponent(workspace)}`,
    script.src
  );

  // Styles are set as properties, which a host page's Content-Security-Policy
  // allows where it would refuse a <style> element or a style attribute.
  const root = document.createElement("div");
  Object.assign(root.style, {
    position: "fixed",
    right: "1rem",
    bottom: "1rem",
    zIndex: "2147483647",
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-end",
    gap: "0.5rem",
  });

  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Contact support";
  button.setAttribute("aria-expanded", "false");
  Object.assign(button.style, {
    padding: "0.75rem 1.25rem",
    border: "1px solid #fff",
    borderRadius: "2rem",
    background: "#1459d2",
    color: "#fff",
    font: "600 1rem/1.25 system-ui, sans-serif",
    boxShadow: "0 4px 12px rgb(0 0 0 / 25%)",
    cursor: "pointer",
  });

  // Made on first use, so a page that is only read loads nothing more.
  let frame;
  const isOpen = () => frame !== undefined && frame.style.display !== "none";

  const open = () => {
    if (!frame) {
      frame = document.createElement("iframe");
      frame.src = address.href;
      frame.title = "Contact support";
      Object.assign(frame.style, {
        width: "min(24rem, calc(100vw - 2rem))",
        height: "min(40rem, calc(100vh - 6rem))",
        border: "1px solid #dde3ee",
        borderRadius: "0.75rem",
        background: "#fff",
        boxShadow: "0 8px 30px rgb(0 0 0 / 25%)",
      });
      root.prepend(frame);
    }
    frame.style.display = "block";
    button.textContent = "Close";
    button.setAttribute("aria-expanded", "true");
    frame.focus();
  };

  // Hidden, not removed: what the visitor has typed stays.
  const close = () => {
    frame.style.display = "none";
    button.textContent = "Contact support";
    button.setAttribute("aria-expanded", "false");
    button.focus();
  };

  button.addEventListener("click", () => (isOpen() ? close() : open()));

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !event.defaultPrevented && isOpen()) {
      close();
    }
  });

  // A key pressed inside the frame never reaches this page, so the form says so.
  window.addEventListener("message", (event) => {
    if (
      isOpen() &&
      event.source === frame.contentWindow &&
      event.origin === address.origin &&
      event.data === "helpdesk:close"
    ) {
      close();
    }
  });

  root.append(button);
  document.body.append(root);
})();
