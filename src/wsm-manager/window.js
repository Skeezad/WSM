// Window commands are handled by the local WebView2 host.
(() => {
  const host = window.chrome?.webview;
  if (!host) return;
  const bar = document.getElementById("window-bar");
  const toggle = bar.querySelector('[data-window="toggle"]');
  host.addEventListener("message", ({data}) => {
    if (data !== "window:maximized" && data !== "window:normal") return;
    const maximized = data === "window:maximized";
    toggle.title = maximized ? "Restore" : "Maximize";
    toggle.setAttribute("aria-label", toggle.title);
    toggle.querySelector("path").setAttribute("d", maximized
      ? "M2 5h9v9H2z M5 5V2h9v9h-3" : "M3 3h10v10H3z");
    bar.hidden = false;
    document.body.classList.add("framed");
  });
  for (const button of bar.querySelectorAll("button")) {
    button.onclick = () => host.postMessage("window:" + button.dataset.window);
  }
  host.postMessage("window:ready");
})();
