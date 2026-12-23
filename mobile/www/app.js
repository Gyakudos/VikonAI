(function () {
  "use strict";

  var STORAGE_KEY = "vikon.remote.address";
  var LOAD_TIMEOUT_MS = 12000;

  var connectScreen = document.getElementById("connect");
  var viewer = document.getElementById("viewer");
  var form = document.getElementById("connect-form");
  var addressInput = document.getElementById("address");
  var errorBox = document.getElementById("connect-error");
  var pasteButton = document.getElementById("paste");
  var frame = document.getElementById("frame");
  var loading = document.getElementById("loading");
  var loadingText = loading.querySelector("p");
  var loadingCancel = document.getElementById("loading-cancel");
  var currentAddress = document.getElementById("current-address");
  var reloadButton = document.getElementById("reload");
  var changeButton = document.getElementById("change");

  var currentUrl = null;
  var loadTimer = null;

  function savedAddress() {
    try {
      return localStorage.getItem(STORAGE_KEY) || "";
    } catch {
      return "";
    }
  }

  function rememberAddress(url) {
    try {
      localStorage.setItem(STORAGE_KEY, url);
    } catch {
      // Private mode can reject storage; the session still works.
    }
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.hidden = false;
  }

  function clearError() {
    errorBox.hidden = true;
    errorBox.textContent = "";
  }

  function normalize(input) {
    var raw = String(input || "").trim();
    if (!raw) return null;
    if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(raw)) {
      raw = "http://" + raw;
    }

    var url;
    try {
      url = new URL(raw);
    } catch {
      return null;
    }

    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname) return null;

    url.hash = "";
    url.search = "";
    return url.toString().replace(/\/+$/, "");
  }

  function withPort(url) {
    var parsed = new URL(url);
    if (!parsed.port && parsed.protocol === "http:") {
      parsed.port = "43110";
    }
    return parsed.toString().replace(/\/+$/, "");
  }

  function startLoading() {
    loading.hidden = false;
    loadingText.textContent = "Connecting to Vikon Studioâ€¦";
    loadingCancel.textContent = "Cancel";
    clearTimeout(loadTimer);
    loadTimer = setTimeout(function () {
      loadingText.textContent =
        "Still tryingâ€¦ Make sure Vikon Studio is open on the PC and mobile access is on. The address may have changed.";
      loadingCancel.textContent = "Change address";
    }, LOAD_TIMEOUT_MS);
  }

  function stopLoading() {
    clearTimeout(loadTimer);
    loadTimer = null;
    loading.hidden = true;
  }

  function connect(url) {
    currentUrl = withPort(url);
    rememberAddress(currentUrl);
    currentAddress.textContent = currentUrl;
    startLoading();
    frame.src = currentUrl;

    connectScreen.hidden = true;
    viewer.hidden = false;

    if (!(history.state && history.state.vikonViewer)) {
      try {
        history.pushState({ vikonViewer: true }, "");
      } catch {
        // Some WebView/preview origins reject history writes; navigation works.
      }
    }
  }

  function backToConnect() {
    clearTimeout(loadTimer);
    loadTimer = null;
    currentUrl = null;
    frame.src = "about:blank";
    viewer.hidden = true;
    connectScreen.hidden = false;
    clearError();

    var saved = savedAddress();
    if (saved) addressInput.value = saved;
    addressInput.focus();
    addressInput.setSelectionRange(
      addressInput.value.length,
      addressInput.value.length,
    );

    if (history.state && history.state.vikonViewer) {
      history.back();
    }
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    clearError();

    var normalized = normalize(addressInput.value);
    if (!normalized) {
      showError(
        "That doesn't look like an address. Use something like http://100.101.102.103:43110.",
      );
      addressInput.focus();
      return;
    }

    connect(normalized);
  });

  addressInput.addEventListener("input", clearError);

  pasteButton.addEventListener("click", function () {
    if (!navigator.clipboard || !navigator.clipboard.readText) {
      addressInput.focus();
      showError("Long-press the address field and paste it manually.");
      return;
    }

    navigator.clipboard
      .readText()
      .then(function (text) {
        if (!text) {
          addressInput.focus();
          return;
        }
        addressInput.value = text.trim();
        clearError();
      })
      .catch(function () {
        addressInput.focus();
        showError("Couldn't read the clipboard â€” paste it manually.");
      });
  });

  frame.addEventListener("load", function () {
    if (!currentUrl) return;
    // Cross-origin pages can't be inspected, but reaching load means the
    // network path works. Give the desktop a moment to paint.
    setTimeout(stopLoading, 250);
  });

  loadingCancel.addEventListener("click", backToConnect);
  changeButton.addEventListener("click", backToConnect);

  reloadButton.addEventListener("click", function () {
    if (!currentUrl) return;
    startLoading();
    frame.src = currentUrl;
  });

  window.addEventListener("popstate", function () {
    if (!viewer.hidden) {
      var url = savedAddress();
      currentUrl = null;
      frame.src = "about:blank";
      viewer.hidden = true;
      connectScreen.hidden = false;
      clearError();
      if (url) addressInput.value = url;
    }
  });

  var initial = savedAddress();
  if (initial) addressInput.value = initial;
})();
