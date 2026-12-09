(function () {
  "use strict";
  var config = window.SWOLO_CONFIG || {};

  function applyText(selector, value) {
    if (!value) return;
    document.querySelectorAll(selector).forEach(function (element) {
      element.textContent = value;
    });
  }

  function applyEmail(selector, value) {
    if (!value) return;
    document.querySelectorAll(selector).forEach(function (link) {
      link.href = "mailto:" + value;
      link.textContent = value;
    });
  }

  applyEmail("[data-support-email]", config.supportEmail);
  applyEmail("[data-privacy-email]", config.privacyEmail);
  applyEmail("[data-security-email]", config.securityEmail);
  applyText("[data-operator-name]", config.operatorName);
  applyText("[data-jurisdiction]", config.jurisdiction);

  var form = document.querySelector("[data-privacy-form]");
  if (!form) return;
  var status = form.querySelector("[data-form-status]");
  var submit = form.querySelector("button[type=submit]");
  if (!status || !submit) return;
  var kind = form.getAttribute("data-kind") || "other";
  var apiBaseUrl =
    typeof config.apiBaseUrl === "string" ? config.apiBaseUrl.replace(/\/+$/, "") : "";

  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    if (!form.reportValidity()) return;
    var data = new FormData(form);
    var email = String(data.get("contact_email") || "").trim();
    var body = String(data.get("body") || "").trim();
    if (!apiBaseUrl || apiBaseUrl.indexOf(".invalid") !== -1) {
      status.className = "error";
      status.textContent =
        "This page is not connected to the SWOLO service yet. Email the support address instead.";
      return;
    }
    submit.disabled = true;
    form.setAttribute("aria-busy", "true");
    status.className = "notice";
    status.textContent = "Sending your request…";
    try {
      var response = await fetch(apiBaseUrl + "/v1/privacy/requests/public", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: kind, body: body, contact_email: email })
      });
      if (response.status !== 202 && response.status !== 200) {
        throw new Error("request failed");
      }
      var result = await response.json();
      form.reset();
      status.className = "notice";
      status.textContent =
        "Request received. Reference " +
        (result.id || "issued by email") +
        ". We aim to respond within one month.";
    } catch (error) {
      status.className = "error";
      status.textContent =
        "The request could not be sent. Please email the support address with the same details.";
    } finally {
      submit.disabled = false;
      form.removeAttribute("aria-busy");
    }
  });
})();
