"use strict";
// Modified by Skeezad: validate setup plans, estimate transfers and recover from service failures.
function validPlan(p) {
  return !!p && typeof p.reuse_installer === "boolean" &&
    typeof p.whpx_ready === "boolean" &&
    Number.isSafeInteger(p.download_bytes) &&
    (p.reuse_installer ? p.download_bytes === 0 : p.download_bytes > 0) &&
    Number.isSafeInteger(p.disk_needed_bytes) && p.disk_needed_bytes > 0 &&
    Number.isSafeInteger(p.free_bytes) && p.free_bytes >= 0;
}

function transferTime(bytes, mbps) {
  const minutes = Math.ceil(bytes * 8 / (mbps * 1e6 * 60));
  const hours = Math.floor(minutes / 60);
  return [hours && hours + " h", minutes % 60 && minutes % 60 + " min"].filter(Boolean).join(" ");
}
// First-time setup uses the full runtime. Pressing Install confirms acceptance of
// Apple's license, stated right above the button) and watches progress.
// Every technical step (download, disks, installer, macOS first boot) happens out of sight.
const API = location.origin;
const pane = document.getElementById("pane");
const steps = ["welcome", "review", "install"];
const S = { step: "welcome", accepted: false, speed: 20, timer: null, shown: 0 };
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

async function api(path, opts = {}) {
  try {
    // Native file pickers can wait indefinitely for the user. Bound only service checks and begin.
    const bounded = !opts.method || path === "/api/setup/begin";
    const signal = bounded ? AbortSignal.timeout(15000) : undefined;
    const r = await fetch(API + path, { cache: "no-store", signal, ...opts });
    const body = await r.json();
    if (r.ok === false) return { ok: false, error: body?.error || "WSM rejected the request." };
    if (body && typeof body === "object" && !Array.isArray(body)) return body;
  } catch {
    return { ok: false, error: "Could not reach the WSM service. Check the connection and try again." };
  }
  return { ok: false, error: "Invalid response from the WSM service." };
}
const gb = (b) => (b / 1e9).toFixed(1).replace(/\.0$/, "") + " GB";
const CHECK = `<svg viewBox="0 0 12 12"><path d="M2.5 6.5l2.2 2.2 4.8-5"/></svg>`;

// Keep step indicators in sync with the current screen.
function syncRail(step) {
  const list = document.getElementById("steps");
  const cur = steps.indexOf(step);
  list.querySelectorAll("li").forEach((li) => {
    const i = steps.indexOf(li.dataset.step);
    li.classList.toggle("done", i < cur || step === "done");
    if (i === cur) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current");
  });
}

async function go(step) {
  S.viewRevision = (S.viewRevision || 0) + 1;
  S.animationToken = (S.animationToken || 0) + 1;
  S.step = step;
  S.failureFoot = null; S.failureBox = null; S.failureError = "";
  pane.dataset.view = step;
  pane.scrollTop = 0;
  syncRail(step);
  await VIEWS[step]();
  pane.classList.add("in");
  const h = pane.querySelector("h2"); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
}

function foot(...buttons) {
  const f = document.createElement("div"); f.className = "foot";
  for (const [label, fn, primary, disabled] of buttons) {
    const b = document.createElement("button"); b.className = "btn" + (primary ? " primary" : " quiet");
    b.textContent = label; b.onclick = fn; b.disabled = !!disabled; f.appendChild(b);
  }
  pane.appendChild(f); return f;
}

const VIEWS = {
  welcome() {
    pane.innerHTML = `
      <div class="art bridge" aria-hidden="true"><div class="bridge-window windows-pane"><div class="bridge-caption"><i></i><i></i><i></i><span>Windows</span></div><div class="window-grid"><i></i><i></i><i></i><i></i></div></div><div class="bridge-window mac-pane"><div class="bridge-caption"><i></i><i></i><i></i><span>macOS</span></div><div class="bridge-apps"><span>⌘</span><span>↗</span><span>✦</span></div><div class="bridge-label">Your apps. One workspace.</div></div></div>
      <h2><small class="product-name">Windows Subsystem for macOS</small>Mac apps,<br>on Windows<span class="period">.</span></h2>
      <p class="lede">Launch Mac apps from Start, switch between windows and share files with your PC. WSM takes care of macOS in the background.</p>`;
    foot(["Get started", () => go("review"), true]);
  },

  async review() {
    const revision = S.viewRevision;
    pane.innerHTML = '<h2>Checking this PC…</h2>';
    const e = await api("/api/setup/plan");
    if (revision !== S.viewRevision) return;
    if (!validPlan(e)) {
      pane.innerHTML = '<h2>Setup check unavailable</h2><p class="lede" role="alert">WSM could not verify download size, storage and virtualization. Check that the WSM service is running and try again.</p>';
      foot(["Check again", () => go("review"), true], ["Back", () => go("welcome")]);
      return;
    }
    const reuse = e.reuse_installer;
    const lowSpace = typeof e.free_bytes === "number" && e.free_bytes < (e.disk_needed_bytes || 40e9);
    const whpxUnavailable = e.whpx_ready === false;
    const sourceUnavailable = !!e.installer_problem;
    const DRIVE_KIND = { nvme: "NVMe SSD (fast)", ssd: "SSD (fast)", hdd: "Hard disk (slow)", usb: "USB drive (slow)" };
    pane.innerHTML = `
      <h2>Ready when you are</h2>
      <p class="lede">${reuse
        ? "Everything needed is already on this PC, so nothing will be downloaded."
        : e.local_package ? "Your local InstallAssistant.pkg will be verified and imported. Only Recovery and small setup components are downloaded." : "Download macOS from Apple, or use an InstallAssistant.pkg already on this PC."}</p>
      <div class="source-card ${e.local_package ? 'local-selected' : ''}">
        <span class="source-icon" aria-hidden="true">${e.local_package ? '↳' : '↓'}</span>
        <div><strong>${e.local_package ? 'Local package + Apple Recovery' : reuse ? 'Verified installer on this PC' : 'Choose your installation source'}</strong>
        <p>${e.local_package ? 'The original package stays untouched. A checksum error stops setup instead of downloading another full installer.' : 'An existing Apple package avoids downloading the full macOS installer again.'}</p></div>
      </div>
      <dl class="facts">
        <div class="fact"><dt>Runtime</dt><dd>${e.macos_name || "macOS Tahoe"}</dd></div>
        <div class="fact"><dt>Download</dt><dd>${reuse ? "Nothing" : "≈ " + formatTransferBytes(e.download_bytes)}</dd></div>
        ${reuse ? "" : `<div class="fact"><dt><label for="mbps">Download time at</label></dt>
          <dd><select id="mbps">${[2,5,10,20,50,100,200,500,1000].map(n =>
            `<option value="${n}" ${n === (S.speed) ? "selected" : ""}>${n} Mbps</option>`).join("")}</select>
          <output id="duration" for="mbps" aria-live="polite"></output></dd></div>`}
        <div class="fact"><dt>Space needed</dt><dd>About ${gb(e.disk_needed_bytes || 40e9)} on ${e.drive || "the selected drive"} during setup, about 20 GB afterwards</dd></div>
        <div class="fact"><dt>Free space</dt><dd>${gb(e.free_bytes)}</dd></div>
        ${DRIVE_KIND[e.drive_kind] ? `<div class="fact"><dt>Drive</dt><dd>${DRIVE_KIND[e.drive_kind]}</dd></div>` : ""}
      </dl>
      <div id="drive-speed"></div>
      <p class="fine" id="storage-path"></p>
      <div class="storage-actions"><button class="btn quiet" id="choose-storage" type="button">Choose storage location…</button>
      ${e.storage_custom ? `<button class="btn quiet" id="default-storage" type="button">Use default location</button>` : ""}
      <button class="btn quiet" id="choose-installer" type="button" title="Choose an Apple InstallAssistant.pkg or a verified WSM installer image">${e.local_package ? 'Change local package…' : 'Use InstallAssistant.pkg / offline image…'}</button>
      ${e.local_package ? '<button class="btn quiet" id="reset-installer" type="button">Download from Apple instead</button>' : ''}
      <button class="btn quiet" id="open-existing" type="button" title="A macOS runtime made by WSM before: moved from another PC or drive, or a backup">Open an existing runtime…</button></div>
      <p class="lede">${reuse ? "Setup usually takes about " + (e.minutes || 45) + " minutes." : "Allow extra time for installation after the download."} Keep using your PC meanwhile; keep it plugged in and awake.</p>
      <p class="fine">By selecting Install you agree to Apple's
        <a href="https://www.apple.com/legal/sla/" target="_blank" rel="noopener">macOS Software License Agreement</a>.
        WSM downloads macOS directly from Apple and never redistributes it.</p>`;
    if (!reuse) {
      const speed = document.getElementById("mbps");
      speed.onchange = () => {
        S.speed = Number(speed.value);
        document.getElementById("duration").textContent = "≈ " + transferTime(e.download_bytes, S.speed);
      };
      speed.onchange();
    }
    document.getElementById("storage-path").textContent = `Runtime storage: ${e.storage_path || e.drive || "Default location"}`;
    if (e.storage_notice) {
      const box = document.createElement("div"); box.className = "warn";
      box.textContent = e.storage_notice;
      document.getElementById("drive-speed").appendChild(box);
    }
    const defaultStorage = document.getElementById("default-storage");
    if (defaultStorage) defaultStorage.onclick = async (event) => {
      const button = event.currentTarget; button.disabled = true;
      const result = await api("/api/setup/storage/reset", { method: "POST" });
      if (result.ok) { await go("review"); }
      else {
        button.disabled = false;
        let error = document.getElementById("storage-error");
        if (!error) { error = document.createElement("p"); error.id = "storage-error"; error.className = "err"; pane.appendChild(error); }
        error.textContent = result.error || "WSM couldn't change its storage location.";
      }
    };
    if (e.drive_kind === "hdd" || e.drive_kind === "usb") {
      // macOS installs and runs from many small reads and writes: on a hard disk or USB drive
      // setup takes about twice as long and apps open far slower afterwards.
      const box = document.createElement("div"); box.className = "warn";
      const what = e.drive_kind === "usb" ? "a USB drive" : "a hard disk";
      box.textContent = `${e.drive || "This drive"} is ${what}. Setup takes about twice as long on it, and Mac apps open noticeably slower afterwards.` +
        (e.fast_drive ? ` ${e.fast_drive} is ${e.fast_drive_kind === "nvme" ? "an NVMe SSD" : "an SSD"} with ${gb(e.fast_drive_free)} free: choose a folder there with "Choose storage location…" for the fastest setup.`
                      : " An SSD with enough free space makes setup and macOS much faster.");
      document.getElementById("drive-speed").appendChild(box);
    }
    document.getElementById("open-existing").onclick = async (event) => {
      const button = event.currentTarget; button.disabled = true;
      const result = await api("/api/setup/open-existing", { method: "POST" });
      if (result.ok) { location.href = "/"; return; }   // the dashboard starts it like an installed runtime
      button.disabled = false;
      if (result.error) {
        let error = document.getElementById("storage-error");
        if (!error) { error = document.createElement("p"); error.id = "storage-error"; error.className = "err"; pane.appendChild(error); }
        error.textContent = result.error;
      }
    };
    const chooseInstaller = document.getElementById("choose-installer");
    if (chooseInstaller) chooseInstaller.onclick = async (event) => {
      const button = event.currentTarget; button.disabled = true;
      button.textContent = "Checking the selected package…";
      const result = await api("/api/setup/installer", { method: "POST" });
      if (result.ok) { await go("review"); return; }
      button.disabled = false;
      button.textContent = "Use InstallAssistant.pkg / offline image…";
      if (result.error) {
        let error = document.getElementById("storage-error");
        if (!error) { error = document.createElement("p"); error.id = "storage-error"; error.className = "err"; pane.appendChild(error); }
        error.textContent = result.error;
      }
    };
    const resetInstaller = document.getElementById("reset-installer");
    if (resetInstaller) resetInstaller.onclick = async () => {
      resetInstaller.disabled = true;
      const result = await api("/api/setup/installer/reset", { method: "POST" });
      if (result.ok) await go("review"); else resetInstaller.disabled = false;
    };
    document.getElementById("choose-storage").onclick = async (event) => {
      const button = event.currentTarget; button.disabled = true;
      const result = await api("/api/setup/storage", { method: "POST" });
      if (result.ok) { await go("review"); }
      else {
        button.disabled = false;
        if (result.error) {
          let error = document.getElementById("storage-error");
          if (!error) { error = document.createElement("p"); error.id = "storage-error"; error.className = "err"; pane.appendChild(error); }
          error.textContent = result.error;
        }
      }
    };
    if (e.emulated) {
      const note = document.createElement("div"); note.className = "warn";
      note.textContent = "This PC has an ARM processor. Windows can't run Intel macOS directly on it, so WSM emulates the processor: setup takes several hours and apps run several times slower than on an Intel or AMD PC.";
      pane.appendChild(note);
    }
    if (whpxUnavailable) {
      const warning = document.createElement("div"); warning.className = "err";
      warning.textContent = e.whpx_problem || "Windows Hypervisor Platform is not available. Turn it on in Windows Features and restart Windows. If it still does not work, check virtualization in BIOS/UEFI and ensure the Windows hypervisor can start.";
      pane.appendChild(warning);
    }
    if (lowSpace) {
      const warning = document.createElement("div"); warning.className = "err";
      warning.textContent = `There isn't enough free space on ${e.drive || "this drive"}: setup needs about ${gb(e.disk_needed_bytes || 40e9)} and ${gb(e.free_bytes || 0)} is free. Free some space or choose another storage location.`;
      pane.appendChild(warning);
    }
    if (sourceUnavailable) {
      const warning = document.createElement("div"); warning.className = "err";
      warning.textContent = e.installer_problem; pane.appendChild(warning);
    }
    foot(["Install", () => { S.accepted = true; return startInstall(); }, true, lowSpace || whpxUnavailable || sourceUnavailable],
         ...(whpxUnavailable || lowSpace ? [["Check again", () => go("review")]] : []),
         ["Back", () => go("welcome")]);
  },

  install() {
    pane.innerHTML = `
      <h2>Installing the macOS runtime</h2>
      <p class="lede">You can close this window. Installation carries on in the background.</p>
      <div class="install">
        <div class="big-ring">
          <svg viewBox="0 0 184 184"><circle class="track" cx="92" cy="92" r="85"/><circle class="fill" id="ring" cx="92" cy="92" r="85"/></svg>
          <div class="num"><div><b id="pct">0%</b><small id="eta">Starting</small></div></div>
        </div>
        <ol class="phases" id="phases">
          ${PHASES.map((p) => `<li data-at="${p.at}"><span class="pi">${CHECK}</span>${p.name}</li>`).join("")}
        </ol>
      </div>
      <div class="detail" id="detail"></div>
      <div class="transfer-card" id="transfer-card" hidden>
        <div class="transfer-head"><strong id="transfer-label"></strong><span id="transfer-percent"></span></div>
        <div class="transfer-track" role="progressbar" id="transfer-progress" aria-valuemin="0" aria-valuemax="100"><i id="transfer-fill"></i></div>
        <p id="transfer-bytes"></p>
      </div>
      <section class="recovery-card" id="recovery-card" hidden>
        <div class="transfer-head"><strong>Live installer view</strong><span class="live-dot" id="preview-status">Live</span></div>
        <div class="recovery-screen"><img id="recovery-preview" alt="Current macOS installer screen" hidden><p id="preview-placeholder">Waiting for the installer display…</p></div>
        <p id="recovery-guide"></p>
        <small>WSM handles Recovery automatically. Restarts and temporary black screens are expected. If setup reports an error, keep this screen and save a diagnostic report before retrying.</small>
      </section>
      <div id="err"></div>`;
    S.shown = 0;
    poll();
  },

  done() {
    const colors = ["#3156ff", "#19b5f2", "#925cff", "#12a46b", "#f3b44f"];
    const bits = Array.from({ length: 14 }, (_, i) =>
      `<i style="--a:${(i * 360) / 14}deg;--c:${colors[i % colors.length]};animation-delay:${300 + (i % 3) * 40}ms"></i>`).join("");
    pane.innerHTML = `
      <div class="done-mark" aria-hidden="true">
        <span class="disc"></span>
        <svg viewBox="0 0 120 120"><path d="M36 62l16 16 34-36"/></svg>
        <span class="burst">${bits}</span>
      </div>
      <h2>You're all set</h2>
      <p class="lede">The macOS runtime is ready. Open any .dmg, .pkg or .zip, or drop it on WSM, and it installs with an icon on your Desktop.</p>`;
    foot(["Open WSM", () => (location.href = "/"), true]);
  },
};

// The checklist the ring walks through; "at" is the overall percent where each phase starts.
const PHASES = [
  { name: "Preparing this PC", at: 0 },
  { name: "Download and verification", at: 2 },
  { name: "Recovery setup", at: 42 },
  { name: "Installing macOS", at: 58 },
  { name: "First start", at: 93 },
  { name: "Finishing touches", at: 97 },
];

let submitting = false;
async function startInstall(retryBox = null) {
  if (submitting) return;
  submitting = true;
  pane.inert = true;
  try {
    const body = { runtime: "full", license_accepted: S.accepted, retry: !!retryBox };
    const r = await api("/api/setup/begin", { method: "POST", body: JSON.stringify(body) });
    // The service might have started the job before the reply was lost. Never replay a POST.
    const current = r.ok === true ? null : await api("/api/setup/progress");
    if (r.ok === true || current?.busy === true || current?.state === "ready") {
      await go("install");
      return;
    }
    let box = retryBox || document.getElementById("setup-error");
    if (!box) {
      box = document.createElement("div");
      box.id = "setup-error";
      box.className = "err";
      box.setAttribute("role", "alert");
      pane.appendChild(box);
    }
    box.textContent = r.error || "WSM could not confirm installation. Check the service and try again.";
  } finally {
    pane.inert = false;
    submitting = false;
  }
}

// Counts the number up smoothly instead of jumping.
function animatePercent(to) {
  const el = document.getElementById("pct"); if (!el) return;
  const from = S.shown;
  const token = S.animationToken = (S.animationToken || 0) + 1;
  const t0 = performance.now(), dur = reduceMotion ? 0 : 300;
  const step = (t) => {
    if (token !== S.animationToken || document.getElementById("pct") !== el) return;
    if (document.getElementById("ring")?.classList.contains("indeterminate")) return;
    const k = dur ? Math.min(1, (t - t0) / dur) : 1;
    const v = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3)));
    el.textContent = v + "%";
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  S.shown = to;
}

async function poll() {
  clearTimeout(S.timer);
  const revision = S.viewRevision;
  const s = await api("/api/setup/progress");
  if (revision !== S.viewRevision) return;
  const ring = document.getElementById("ring"); if (!ring) return;
  if (!s.state || s.state === "unknown") {
    document.getElementById("eta").textContent = "Reconnecting…";
    document.getElementById("detail").textContent = "Waiting for WSM. Setup may still be running.";
    S.timer = setTimeout(poll, 3000);
    return;
  }
  const pct = Math.max(S.shown || 0, Math.max(1, Math.min(100, Math.round(s.percent || 0))));
  // Download progress belongs to individual files; copy progress is estimated from time.
  // Neither is a truthful percentage of the whole installation.
  const indeterminate = (s.state === "downloading" && !s.bytes_total) || s.state === "copying";
  ring.classList.toggle("indeterminate", indeterminate);
  ring.style.strokeDashoffset = indeterminate ? "390" : String(534 * (1 - pct / 100));
  if (indeterminate) document.getElementById("pct").textContent = "…";
  else animatePercent(pct);
  document.getElementById("eta").textContent = s.title || "Working";
  document.getElementById("detail").textContent = s.detail || "";
  updateInstallDetails(s);
  // Recovery and first-run choices are handled automatically by the runtime.
  const phasePct = s.state === "downloading" ? 8 : s.state === "installing" ? 58 : s.state === "first_boot" ? 93 : s.state === "finishing" ? 97 : pct;
  document.querySelectorAll("#phases li").forEach((li, i, all) => {
    const at = +li.dataset.at, next = i + 1 < all.length ? +all[i + 1].dataset.at : 101;
    li.classList.toggle("done", phasePct >= next || s.state === "ready");
    li.classList.toggle("now", phasePct >= at && phasePct < next && s.state !== "ready");
  });
  const err = document.getElementById("err");
  if (s.state === "idle" && s.busy === false) {
    document.getElementById("eta").textContent = "Setup stopped";
    document.getElementById("detail").textContent = "WSM has no active installation. Review the settings before restarting.";
    foot(["Review settings", () => go("review"), true]);
    return;
  }
  if (s.state !== "failed" && S.failureFoot) {
    S.failureFoot.remove(); S.failureFoot = null; S.failureBox = null; S.failureError = "";
    err.innerHTML = "";
  }
  if (s.state === "failed") {
    if (!S.failureFoot) {
    err.innerHTML = "";
    const box = document.createElement("div"); box.className = "err"; box.textContent = s.error || "Setup stopped.";
    err.appendChild(box);
    S.failureBox = box; S.failureError = s.error || "Setup stopped.";
    S.failureFoot = foot(["Try again", () => startInstall(box), true],
                   ["Save diagnostic report", async () => { const r = await api("/api/diagnostics/export", { method: "POST" }); box.textContent = r.ok ? "Report saved to " + r.path : "Couldn't save the report."; }]);
    } else if (S.failureError !== (s.error || "Setup stopped.")) {
      S.failureError = s.error || "Setup stopped."; S.failureBox.textContent = S.failureError;
    }
    // Another window or a recovered service can resume setup after this page shows an error.
    // Continue GET polling without submitting another installation request.
    S.timer = setTimeout(poll, 3000);
    return;
  }
  if (s.state === "ready") { setTimeout(() => go("done"), 700); return; }
  S.timer = setTimeout(poll, 2000);
}

function updateInstallDetails(s) {
  const card = document.getElementById("transfer-card");
  if (card) {
    const known = Number.isSafeInteger(s.bytes_total) && s.bytes_total > 0 && Number.isSafeInteger(s.bytes_done);
    card.hidden = !known;
    if (known) {
      const done = Math.max(0, Math.min(s.bytes_done, s.bytes_total));
      const percent = Math.floor(done / s.bytes_total * 100);
      document.getElementById("transfer-label").textContent = s.transfer_label || "Current file";
      document.getElementById("transfer-percent").textContent = percent + "%";
      document.getElementById("transfer-fill").style.width = percent + "%";
      document.getElementById("transfer-progress").setAttribute("aria-valuenow", String(percent));
      document.getElementById("transfer-bytes").textContent = formatTransferBytes(done) + " / " + formatTransferBytes(s.bytes_total) + (s.transfer_network ? " · Download" : " · Local verification / import");
    }
  }
  const recovery = document.getElementById("recovery-card");
  if (!recovery) return;
  const visible = ["booting","disk","copying","installing","first_boot","finishing","failed"].includes(s.state);
  recovery.hidden = !visible;
  if (!visible) return;
  document.getElementById("preview-status").textContent = s.state === "failed" || s.preview_age_ms > 10000 ? "Last frame" : "Live";
  const guides = {
    booting: "Starting Recovery. If a language chooser appears, WSM selects it and opens Terminal automatically.",
    disk: "Preparing only the virtual macOS disk. Do not select or erase a different disk in Recovery.",
    copying: "Verifying and preparing the installer on the virtual disk. Large local packages can take several minutes.",
    installing: "macOS is installing. Several restarts are normal; progress can stay at one stage while files are expanded.",
    first_boot: "The first login takes longer. WSM is preparing the account and completing Apple's setup screens.",
    finishing: "Connecting the desktop and finishing application integration.",
    failed: "Setup needs attention. Read the error below, save diagnostics, then retry. Your local package is preserved."
  };
  document.getElementById("recovery-guide").textContent = guides[s.state];
  const image = document.getElementById("recovery-preview");
  const placeholder = document.getElementById("preview-placeholder");
  image.onerror = () => { if (!image.dataset.loaded) { image.hidden = true; placeholder.hidden = false; } };
  image.onload = () => { image.dataset.loaded = "true"; image.hidden = false; placeholder.hidden = true; };
  image.src = API + "/api/setup/preview.bmp?t=" + Date.now();
}
function formatTransferBytes(bytes) {
  return bytes >= 1e9 ? Number((bytes / 1e9).toFixed(2)) + " GB" : Number((bytes / 1e6).toFixed(1)) + " MB";
}

async function resumeSetup() {
  const s = await api("/api/setup/progress");
  if (!s.state || s.state === "unknown") {
    pane.innerHTML = '<h2>Waiting for WSM</h2><p class="lede" role="alert">Could not check the current installation. Make sure the WSM service is running.</p>';
    foot(["Check again", resumeSetup, true]);
    return;
  }
  if (s.busy || !["idle", "failed", "ready"].includes(s.state)) { S.accepted = true; go("install"); }
  else go(s.state === "ready" ? "done" : "welcome");
}
resumeSetup();

// Endless animations pause while the window is hidden or in the background: each animated frame
// redraws the whole window on the GPU (#247). One-off ones (a page or tile coming in) always run, or
// the page would stay at their first, invisible frame. Only animations paused here are resumed.
const motionPaused = new Set();
function syncMotion() {
  const still = (document.hidden || !document.hasFocus()) && !document.body.classList.contains("dropping");
  for (const a of document.getAnimations()) {
    if (!a.effect || a.effect.getTiming().iterations !== Infinity) continue;
    if (still && a.playState === "running") { a.pause(); motionPaused.add(a); }
    else if (!still && motionPaused.delete(a)) a.play();
  }
  if (!still) motionPaused.clear();
}
addEventListener("focus", syncMotion); addEventListener("blur", syncMotion);
document.addEventListener("visibilitychange", syncMotion);
setInterval(syncMotion, 2000);   // animations that started since (a new state, a new tile)
syncMotion();
