(() => {
  "use strict";
  const API_URL = "https://www.grexlabs.in/api/v1/images/generations";
  const DB_NAME = "stillframe-tablet-v1";
  const STORE_NAME = "images";
  const MAX_HISTORY = 8;
  const $ = (selector) => document.querySelector(selector);

  const promptInput = $("#prompt");
  const generateBtn = $("#generateBtn");
  const generateLabel = $("#generateLabel");
  const emptyState = $("#emptyState");
  const loadingState = $("#loadingState");
  const gallery = $("#gallery");
  const notice = $("#notice");
  const statusText = $("#statusText");
  const statusDot = $("#statusDot");
  const resultCount = $("#resultCount");
  const clearHistoryBtn = $("#clearHistory");
  let selectedRatio = "square";
  let busy = false;
  let dbPromise;
  let activeObjectUrls = [];
  let deferredInstallPrompt = null;

  const STYLE_PROMPTS = {
    photo: "Photorealistic professional photograph, believable natural lighting, realistic materials and textures, authentic fine detail, lifelike color and natural imperfections.",
    cinema: "Photorealistic cinematic film still, thoughtful composition, atmospheric practical lighting, subtle film grain, natural color grading and realistic details.",
    portrait: "Photorealistic editorial portrait photography, natural facial details and skin texture, relaxed authentic expression, soft directional light, shallow depth of field.",
    product: "Premium photorealistic commercial product photography, accurate materials, controlled studio lighting, crisp focus, refined reflections and clean composition.",
    architecture: "Photorealistic architectural photography, accurate perspective, realistic building materials, balanced natural light, crisp details and professional composition.",
    macro: "Photorealistic macro photography, precise fine texture, close focus, natural depth of field, detailed subject and believable lighting.",
    illustration: "High-quality digital illustration, polished composition, carefully designed shapes, rich details and refined visual finish."
  };

  function setStatus(message, state = "ready") {
    statusText.textContent = message;
    statusDot.className = state === "ready" ? "" : state;
  }

  function showNotice(message = "") {
    notice.textContent = message;
  }

  function setBusy(value) {
    busy = value;
    generateBtn.disabled = value;
    generateBtn.classList.toggle("busy", value);
    generateLabel.textContent = value ? "Generating…" : "Generate image";
    loadingState.classList.toggle("hidden", !value);
    if (value) {
      emptyState.classList.add("hidden");
      gallery.classList.add("hidden");
      setStatus("Generating on remote GPU…", "busy");
    }
  }

  function updateCharCount() {
    $("#charCount").textContent = `${promptInput.value.length} / 1200`;
  }

  function openDatabase() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) {
        reject(new Error("This browser does not support local image history."));
        return;
      }
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
          store.createIndex("created", "created");
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Could not open local image history."));
    });
    return dbPromise;
  }

  async function saveImageRecord(record) {
    const db = await openDatabase();
    await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).put(record);
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error || new Error("Could not save this image."));
      transaction.onabort = () => reject(transaction.error || new Error("Saving the image was cancelled."));
    });
    await trimHistory();
  }

  async function getHistory() {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAll();
      request.onsuccess = () => resolve((request.result || []).sort((a, b) => b.created - a.created));
      request.onerror = () => reject(request.error || new Error("Could not read image history."));
    });
  }

  async function trimHistory() {
    const records = await getHistory();
    if (records.length <= MAX_HISTORY) return;
    const removeIds = records.slice(MAX_HISTORY).map((record) => record.id);
    const db = await openDatabase();
    await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, "readwrite");
      const store = transaction.objectStore(STORE_NAME);
      removeIds.forEach((id) => store.delete(id));
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error || new Error("Could not trim old images."));
    });
  }

  async function clearHistory() {
    const db = await openDatabase();
    await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).clear();
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error || new Error("Could not clear image history."));
    });
  }

  function releaseObjectUrls() {
    activeObjectUrls.forEach((url) => URL.revokeObjectURL(url));
    activeObjectUrls = [];
  }

  async function renderGallery() {
    releaseObjectUrls();
    let records = [];
    try {
      records = await getHistory();
    } catch (error) {
      showNotice(error.message || "Local image history is unavailable in this browser.");
    }
    resultCount.textContent = `${records.length} IMAGE${records.length === 1 ? "" : "S"}`;
    clearHistoryBtn.classList.toggle("hidden", records.length === 0);
    gallery.replaceChildren();

    if (!records.length) {
      gallery.classList.add("hidden");
      emptyState.classList.remove("hidden");
      return;
    }

    emptyState.classList.add("hidden");
    gallery.classList.remove("hidden");
    for (const record of records) {
      const card = document.createElement("article");
      card.className = "image-card";
      const objectUrl = record.blob ? URL.createObjectURL(record.blob) : record.imageUrl;
      if (record.blob) activeObjectUrls.push(objectUrl);

      const imageLink = document.createElement("a");
      imageLink.href = objectUrl;
      imageLink.target = "_blank";
      imageLink.rel = "noopener";
      imageLink.setAttribute("aria-label", "Open full-size image");
      const image = document.createElement("img");
      image.src = objectUrl;
      image.alt = record.prompt ? `Generated image: ${record.prompt}` : "Generated image";
      image.loading = "lazy";
      image.style.setProperty("--ratio", record.ratio === "portrait" ? "3 / 4" : record.ratio === "landscape" ? "4 / 3" : "1 / 1");
      imageLink.append(image);

      const footer = document.createElement("div");
      footer.className = "image-card-info";
      const label = document.createElement("span");
      const time = new Date(record.created).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
      label.textContent = time;
      const actions = document.createElement("div");
      actions.className = "image-actions";
      const download = document.createElement("a");
      download.href = objectUrl;
      if (record.blob) {
        const extension = record.blob.type.includes("jpeg") ? "jpg" : record.blob.type.includes("webp") ? "webp" : "png";
        download.download = `stillframe-${record.id}.${extension}`;
      } else {
        download.target = "_blank";
        download.rel = "noopener";
      }
      download.textContent = record.blob ? "SAVE ↓" : "OPEN ↗";
      const reuse = document.createElement("button");
      reuse.type = "button";
      reuse.textContent = "REUSE PROMPT";
      reuse.addEventListener("click", () => {
        promptInput.value = record.originalPrompt || record.prompt || "";
        updateCharCount();
        promptInput.scrollIntoView({ behavior: "smooth", block: "center" });
        showNotice("Prompt restored. Edit it or generate again.");
      });
      actions.append(download, reuse);
      footer.append(label, actions);
      card.append(imageLink, footer);
      gallery.append(card);
    }
  }

  function dimensionsFor(ratio, size) {
    const base = Number(size);
    if (ratio === "portrait") return `${Math.round(base * 0.75)}x${base}`;
    if (ratio === "landscape") return `${base}x${Math.round(base * 0.75)}`;
    return `${base}x${base}`;
  }

  function decodeBase64Image(value) {
    let mime = "image/png";
    let base64 = value;
    const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.*)$/s.exec(value);
    if (match) {
      mime = match[1];
      base64 = match[2];
    }
    const binary = atob(base64.replace(/\s/g, ""));
    const chunkSize = 1024 * 64;
    const chunks = [];
    for (let offset = 0; offset < binary.length; offset += chunkSize) {
      const slice = binary.slice(offset, offset + chunkSize);
      const bytes = new Uint8Array(slice.length);
      for (let index = 0; index < slice.length; index += 1) bytes[index] = slice.charCodeAt(index);
      chunks.push(bytes);
    }
    return new Blob(chunks, { type: mime });
  }

  async function resolveImageData(imageItem) {
    if (typeof imageItem.b64_json === "string" && imageItem.b64_json.length > 0) {
      return { blob: decodeBase64Image(imageItem.b64_json), imageUrl: null };
    }
    if (typeof imageItem.url === "string" && imageItem.url.startsWith("https://")) {
      try {
        const response = await fetch(imageItem.url, { mode: "cors", cache: "no-store" });
        if (response.ok) {
          const blob = await response.blob();
          if (blob.type.startsWith("image/")) return { blob, imageUrl: null };
        }
      } catch {
        // A cross-origin image URL can still be displayed even when it cannot be cached as a Blob.
      }
      return { blob: null, imageUrl: imageItem.url };
    }
    throw new Error("The image service returned an unknown image format.");
  }

  function readApiError(data, status) {
    const message = data?.error?.message || data?.detail || data?.message || data?.error || "";
    if (status === 429) return "The free image service is busy or its daily IP limit has been reached. Try again later.";
    if (status === 413) return "The image request was too large. Choose a smaller image size or fewer variations.";
    if (status === 503 || status === 502) return "The image service is temporarily unavailable. Please try again later.";
    if (typeof message === "string" && message.trim()) return message.trim();
    return `Image generation failed (HTTP ${status}). Please try again.`;
  }

  async function generate() {
    if (busy) return;
    const originalPrompt = promptInput.value.trim();
    if (originalPrompt.length < 5) {
      showNotice("Add a little more detail to your prompt first.");
      promptInput.focus();
      return;
    }

    const style = STYLE_PROMPTS[$("#style").value] || STYLE_PROMPTS.photo;
    const finalPrompt = `${originalPrompt}. ${style}`;
    const count = Number($("#count").value);
    const size = dimensionsFor(selectedRatio, $("#size").value);
    showNotice("");
    $("#loadingText").textContent = "Sending your prompt to the image engine…";
    setBusy(true);

    const started = performance.now();
    try {
      const response = await fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({
          prompt: finalPrompt,
          n: count,
          size,
          model: "auto",
          response_format: "b64_json"
        })
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(readApiError(data, response.status));
      if (!Array.isArray(data.data) || data.data.length === 0) {
        throw new Error("The image service did not return an image. Try a different description.");
      }

      let saved = 0;
      for (const imageItem of data.data) {
        const imageData = await resolveImageData(imageItem);
        if (imageData.blob && !imageData.blob.type.startsWith("image/")) throw new Error("The image response was not a valid image.");
        const id = (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`).replace(/[^a-zA-Z0-9-]/g, "");
        await saveImageRecord({
          id,
          blob: imageData.blob,
          imageUrl: imageData.imageUrl,
          prompt: finalPrompt,
          originalPrompt,
          ratio: selectedRatio,
          created: Date.now()
        });
        saved += 1;
      }

      const elapsed = Math.max(1, Math.round((performance.now() - started) / 1000));
      await renderGallery();
      setStatus(`Done · ${saved} image${saved === 1 ? "" : "s"} saved on this device`, "ready");
      showNotice(`${saved} image${saved === 1 ? "" : "s"} created in about ${elapsed}s. Use SAVE to download a copy.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Something went wrong while creating your image.";
      if (/failed to fetch|networkerror|load failed/i.test(message)) {
        showNotice("Could not reach the image service. Check your internet connection; if it keeps happening, the service may be unavailable or block this browser request.");
      } else {
        showNotice(message);
      }
      setStatus("Generation failed", "error");
      try {
        const records = await getHistory();
        if (records.length) await renderGallery();
        else emptyState.classList.remove("hidden");
      } catch {
        emptyState.classList.remove("hidden");
      }
    } finally {
      setBusy(false);
    }
  }

  promptInput.addEventListener("input", updateCharCount);
  promptInput.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") generate();
  });
  generateBtn.addEventListener("click", generate);
  $("#clearPrompt").addEventListener("click", () => {
    promptInput.value = "";
    updateCharCount();
    showNotice("");
    promptInput.focus();
  });

  document.querySelectorAll(".ratio").forEach((button) => {
    button.addEventListener("click", () => {
      selectedRatio = button.dataset.ratio;
      document.querySelectorAll(".ratio").forEach((option) => {
        const active = option === button;
        option.classList.toggle("selected", active);
        option.setAttribute("aria-pressed", String(active));
      });
    });
  });

  document.querySelectorAll(".example-chip").forEach((button) => {
    button.addEventListener("click", () => {
      promptInput.value = button.dataset.prompt || "";
      updateCharCount();
      promptInput.focus();
      showNotice("Example prompt loaded. Change any details before generating.");
    });
  });

  clearHistoryBtn.addEventListener("click", async () => {
    try {
      await clearHistory();
      await renderGallery();
      showNotice("Saved image history cleared from this browser.");
      setStatus("Ready · cloud engine", "ready");
    } catch (error) {
      showNotice(error.message || "Could not clear local history.");
    }
  });

  const aboutDialog = $("#aboutDialog");
  $("#aboutBtn").addEventListener("click", () => aboutDialog.showModal());
  $("#closeAbout").addEventListener("click", () => aboutDialog.close());
  aboutDialog.addEventListener("click", (event) => { if (event.target === aboutDialog) aboutDialog.close(); });

  const installDialog = $("#installDialog");
  $("#closeInstall").addEventListener("click", () => installDialog.close());
  installDialog.addEventListener("click", (event) => { if (event.target === installDialog) installDialog.close(); });
  $("#installBtn").addEventListener("click", async () => {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice.catch(() => null);
      deferredInstallPrompt = null;
      $("#installBtn").classList.add("hidden");
    } else {
      installDialog.showModal();
    }
  });

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    $("#installBtn").classList.remove("hidden");
  });
  window.addEventListener("appinstalled", () => {
    $("#installBtn").classList.add("hidden");
    showNotice("Stillframe has been installed.");
  });

  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./service-worker.js", { scope: "./" }).catch(() => {
        // The app still works without offline shell caching.
      });
    });
  }

  updateCharCount();
  renderGallery().catch(() => {
    setStatus("Ready · cloud engine", "ready");
    emptyState.classList.remove("hidden");
  });
  setStatus("Ready · cloud engine", "ready");
})();
