(function () {
  "use strict";

  var DATA = window.__SWOLO_PREVIEW__;
  var PLATFORMS = [
    { id: "ios", label: "iOS" },
    { id: "android", label: "Android" },
  ];
  var STATUS_LABELS = {
    passed: "Passed",
    captured: "Captured · run failed",
    failed: "Failed",
    untested: "Untested",
    partial: "Run passed · incomplete",
  };
  var STATUS_HELP = {
    passed: "Screenshot captured and the latest workflow run passed",
    captured: "Screenshot exists, but the latest workflow run failed later",
    failed: "Screen not captured and the latest workflow run failed",
    untested: "No preview artifact for this platform yet",
  };

  var grid = document.getElementById("grid");
  if (!DATA || !Array.isArray(DATA.screens)) {
    grid.textContent = "Preview data was not embedded in this page. Rebuild the gallery with scripts/build-mobile-preview.mjs.";
    return;
  }

  var filter = "both";
  var lightbox = null;
  var lastTrigger = null;

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function platformLabel(id) {
    var found = PLATFORMS.filter(function (p) { return p.id === id; })[0];
    return found ? found.label : id;
  }

  function badge(status, label) {
    return el("span", "badge badge--" + status, label || STATUS_LABELS[status] || status);
  }

  function formatDate(iso) {
    if (!iso) return "Unknown";
    var date = new Date(iso);
    if (isNaN(date.getTime())) return String(iso);
    var text = date.toLocaleString("en-GB", {
      timeZone: "UTC",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    return text + " UTC";
  }

  function shortSha(sha) {
    return sha ? String(sha).slice(0, 7) : "unknown";
  }

  function repoUrl(path) {
    return "https://github.com/" + DATA.repository + (path || "");
  }

  function metaItem(label, valueNode) {
    var wrap = el("div");
    wrap.appendChild(el("dt", null, label));
    var dd = el("dd");
    if (typeof valueNode === "string") dd.textContent = valueNode;
    else dd.appendChild(valueNode);
    wrap.appendChild(dd);
    return wrap;
  }

  function link(href, text) {
    var a = el("a", null, text);
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener";
    return a;
  }

  function renderHeader() {
    var meta = document.getElementById("build-meta");
    meta.textContent = "";

    var commitValue = el("span");
    commitValue.appendChild(link(repoUrl("/commit/" + DATA.commit), shortSha(DATA.commit)));
    meta.appendChild(metaItem("Build commit", commitValue));
    meta.appendChild(metaItem("Published", formatDate(DATA.generated_at)));

    var repoValue = el("span");
    repoValue.appendChild(link(repoUrl(""), DATA.repository));
    meta.appendChild(metaItem("Repository", repoValue));

    var previewValue = el("span");
    previewValue.appendChild(link(DATA.gallery_url, DATA.gallery_url.replace(/^https?:\/\//, "").replace(/\/$/, "")));
    meta.appendChild(metaItem("Gallery URL", previewValue));
  }

  function capturedCount(platformId) {
    return DATA.screens.filter(function (screen) {
      return screen.shots[platformId] && screen.shots[platformId].src;
    }).length;
  }

  function renderControls() {
    var switcher = document.getElementById("platform-switch");
    switcher.textContent = "";
    var options = [
      { id: "both", label: "Both", count: null },
      { id: "ios", label: "iOS", count: capturedCount("ios") },
      { id: "android", label: "Android", count: capturedCount("android") },
    ];
    options.forEach(function (option) {
      var button = el("button", null, option.label);
      button.type = "button";
      button.setAttribute("aria-pressed", filter === option.id ? "true" : "false");
      if (option.count !== null) button.appendChild(el("span", "count", String(option.count)));
      button.addEventListener("click", function () {
        filter = option.id;
        renderControls();
        renderGrid();
      });
      switcher.appendChild(button);
    });

    var legend = document.getElementById("legend");
    legend.textContent = "";
    ["passed", "captured", "failed", "untested"].forEach(function (status) {
      var item = el("span", "legend-item");
      item.title = STATUS_HELP[status];
      item.appendChild(badge(status));
      item.appendChild(document.createTextNode(
        status === "passed" ? "passed" : status === "captured" ? "run failed later" : status === "failed" ? "not captured" : "not run yet"
      ));
      legend.appendChild(item);
    });
  }

  function renderRuns() {
    var container = document.getElementById("runs");
    container.textContent = "";
    ["ios", "android"].forEach(function (platformId) {
      var platform = DATA.platforms[platformId] || {};
      var card = el("article", "run-card");
      var head = el("div", "run-head");
      head.appendChild(el("h2", null, platform.label || platformLabel(platformId)));
      head.appendChild(badge(platform.status || "untested", STATUS_LABELS[platform.status] || "Untested"));
      card.appendChild(head);

      var total = DATA.screens.length;
      var captured = capturedCount(platformId);
      card.appendChild(el("p", "run-captured", captured + " of " + total + " screens captured."));

      var meta = el("p", "run-meta");
      var runNumber = platform.run_number || platform.run_id;
      if (platform.run_url && runNumber) {
        meta.appendChild(document.createTextNode("Workflow run #" + runNumber + " · "));
        meta.appendChild(link(platform.run_url, "open run"));
        meta.appendChild(document.createTextNode(" · " + formatDate(platform.created_at)));
      } else if (runNumber) {
        meta.textContent = "Workflow run #" + runNumber + " · " + formatDate(platform.created_at);
      } else {
        meta.textContent = platform.reason || "No completed preview run yet.";
      }
      card.appendChild(meta);

      if (platform.head_sha) {
        var commitLine = el("p", "run-meta", "Commit ");
        commitLine.appendChild(link(repoUrl("/commit/" + platform.head_sha), shortSha(platform.head_sha)));
        if (platform.conclusion) {
          commitLine.appendChild(document.createTextNode(" · workflow result: " + String(platform.conclusion).replace(/_/g, " ")));
        }
        card.appendChild(commitLine);
      }

      card.appendChild(el("p", "run-source", platform.source || "Native build on a GitHub-hosted runner"));
      container.appendChild(card);
    });
  }

  function visiblePlatforms() {
    return filter === "both" ? ["ios", "android"] : [filter];
  }

  function openLightbox(screenId, platformId, trigger) {
    lastTrigger = trigger || null;
    lightbox = { screenId: screenId, platformId: platformId };
    renderLightbox();
    var viewer = document.getElementById("viewer");
    viewer.hidden = false;
    document.body.style.overflow = "hidden";
    document.getElementById("close").focus();
  }

  function closeLightbox() {
    if (!lightbox) return;
    lightbox = null;
    document.getElementById("viewer").hidden = true;
    document.body.style.overflow = "";
    if (lastTrigger && typeof lastTrigger.focus === "function") lastTrigger.focus();
    lastTrigger = null;
  }

  function capturedScreens(platformId) {
    return DATA.screens.filter(function (screen) {
      var shot = screen.shots[platformId];
      return shot && shot.src;
    });
  }

  function stepLightbox(delta) {
    if (!lightbox) return;
    var list = capturedScreens(lightbox.platformId);
    if (!list.length) return;
    var current = list.map(function (s) { return s.id; }).indexOf(lightbox.screenId);
    if (current === -1) current = 0;
    var next = (current + delta + list.length) % list.length;
    lightbox.screenId = list[next].id;
    renderLightbox();
  }

  function renderLightbox() {
    if (!lightbox) return;
    var screen = DATA.screens.filter(function (s) { return s.id === lightbox.screenId; })[0];
    if (!screen) return;
    var shot = screen.shots[lightbox.platformId];
    if (!shot || !shot.src) {
      var fallback = PLATFORMS.filter(function (p) {
        return screen.shots[p.id] && screen.shots[p.id].src;
      })[0];
      if (!fallback) return;
      lightbox.platformId = fallback.id;
      shot = screen.shots[fallback.id];
    }

    var img = document.getElementById("viewer-img");
    img.src = shot.src;
    img.alt = screen.title + " on " + platformLabel(lightbox.platformId);

    var tabs = document.getElementById("viewer-tabs");
    tabs.textContent = "";
    var availablePlatforms = PLATFORMS.filter(function (p) {
      return screen.shots[p.id] && screen.shots[p.id].src;
    });
    if (availablePlatforms.length > 1) {
      availablePlatforms.forEach(function (p) {
        var button = el("button", null, p.label);
        button.type = "button";
        button.setAttribute("aria-pressed", p.id === lightbox.platformId ? "true" : "false");
        button.addEventListener("click", function () {
          lightbox.platformId = p.id;
          renderLightbox();
        });
        tabs.appendChild(button);
      });
    }

    var caption = document.getElementById("viewer-label");
    caption.textContent = "";
    caption.appendChild(el("strong", null, screen.title + " · " + platformLabel(lightbox.platformId)));
    caption.appendChild(document.createTextNode(screen.description));
    caption.appendChild(el("div", null, "Status: " + (STATUS_HELP[shot.status] || shot.status) + (shot.reason ? " — " + shot.reason : "")));

    var list = capturedScreens(lightbox.platformId);
    document.getElementById("prev").disabled = list.length < 2;
    document.getElementById("next").disabled = list.length < 2;
  }

  function renderGrid() {
    grid.textContent = "";
    grid.dataset.mode = filter;
    var shown = visiblePlatforms();

    DATA.screens.forEach(function (screen, index) {
      var card = el("article", "screen-card");

      var head = el("div", "screen-head");
      head.appendChild(el("span", "screen-num", String(index + 1).padStart(2, "0")));
      var textWrap = el("div");
      textWrap.appendChild(el("h2", null, screen.title));
      textWrap.appendChild(el("p", "screen-desc", screen.description));
      head.appendChild(textWrap);
      card.appendChild(head);

      var shots = el("div", "shots");
      shown.forEach(function (platformId) {
        var shot = screen.shots[platformId] || { status: "untested", src: null, reason: "No preview data." };
        var fig = el("figure", "shot");

        var cap = el("figcaption", "shot-cap");
        cap.appendChild(el("span", "shot-platform", platformLabel(platformId)));
        cap.appendChild(badge(shot.status));
        fig.appendChild(cap);

        var phone = el("div", "phone");
        if (shot.src) {
          var button = el("button", "shot-open");
          button.type = "button";
          button.setAttribute("aria-label", "Expand " + screen.title + " on " + platformLabel(platformId));
          var img = document.createElement("img");
          img.src = shot.src;
          img.alt = screen.title + " screen of the SWOLO " + platformLabel(platformId) + " app";
          img.width = 720;
          img.height = 1600;
          if (index > 2) img.loading = "lazy";
          button.appendChild(img);
          button.addEventListener("click", function () {
            openLightbox(screen.id, platformId, button);
          });
          phone.appendChild(button);
        } else {
          var empty = el("div", "phone-empty");
          empty.appendChild(el("span", "phone-empty-status", STATUS_LABELS[shot.status] || "Untested"));
          var note = shot.reason || STATUS_HELP[shot.status] || "No screenshot yet.";
          empty.appendChild(el("span", "phone-empty-note", note));
          phone.appendChild(empty);
        }
        fig.appendChild(phone);
        shots.appendChild(fig);
      });
      card.appendChild(shots);
      grid.appendChild(card);
    });
  }

  function renderFooter() {
    var foot = document.getElementById("foot");
    foot.textContent = "";
    var parts = [
      "SWOLO mobile preview",
      "commit " + shortSha(DATA.commit),
      "published " + formatDate(DATA.generated_at),
      "generated by scripts/build-mobile-preview.mjs",
    ];
    foot.textContent = parts.join(" · ");
  }

  // Viewer controls
  document.getElementById("close").addEventListener("click", closeLightbox);
  document.getElementById("prev").addEventListener("click", function () { stepLightbox(-1); });
  document.getElementById("next").addEventListener("click", function () { stepLightbox(1); });
  document.getElementById("viewer").addEventListener("click", function (event) {
    if (event.target === event.currentTarget) closeLightbox();
  });
  document.addEventListener("keydown", function (event) {
    if (!lightbox) return;
    if (event.key === "Escape") closeLightbox();
    if (event.key === "ArrowLeft") stepLightbox(-1);
    if (event.key === "ArrowRight") stepLightbox(1);
  });

  renderHeader();
  renderControls();
  renderRuns();
  renderGrid();
  renderFooter();
})();
