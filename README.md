# STILLFRAME — Tablet Edition

A lightweight, installable web app designed for Android tablets and phones. The browser runs the interface; remote servers generate the images, so the tablet does not download or run a large Stable Diffusion model.

## What changed from the desktop build

- Removed Python, PyTorch, Diffusers and the local SDXL Turbo runtime.
- Replaced local inference with the GrexLabs keyless image-generation endpoint.
- Added a responsive touch-first interface for tablet and phone screens.
- Added PWA files so the app can be installed from a secure HTTPS host.
- Added local image history using IndexedDB and direct PNG/JPEG downloads.
- Added progress, request-error, service-unavailable and rate-limit handling.

## Free-tier limit and privacy

The GrexLabs image API currently documents anonymous, keyless image generation with a limit of up to **100 requests per IP per UTC day** (plus short-window rate limits). This is not unlimited. Limits, available upstream models, availability and API behavior can change. Read the current details at https://www.grexlabs.in/image-api.

Prompts are sent to GrexLabs and the upstream provider it selects. Do not submit passwords, private information, or sensitive personal details. See the provider privacy page at https://grexlabs.in/privacy.

## Deploy for Android / install on the tablet

This is a static web app; it does not need Python or a build step.

1. Upload the contents of this folder to a static HTTPS host such as Netlify or Cloudflare Pages. Upload the folder contents (not the outer ZIP itself).
2. Open the published HTTPS address in Chrome on the Galaxy Tab A9+.
3. Open Chrome's three-dot menu and choose **Install app** or **Add to Home screen**.
4. Launch Stillframe from the home screen.

The service worker caches the app shell for faster repeat opens and offline viewing. Image generation itself requires internet access.

## Test notes

- The HTML/CSS/JS are standalone and use no frontend framework or build tooling.
- The image endpoint is called directly from the browser. If the service blocks cross-origin browser calls, the UI will report a connection error; a same-origin serverless proxy would then be needed.
- The remote image request could not be executed in this build environment, so end-to-end generation and provider CORS behavior have not been verified here.
