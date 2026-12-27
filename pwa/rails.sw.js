import {
  initRailsVM,
  Progress,
  registerSQLiteWasmInterface,
  RackHandler,
} from "wasmify-rails";

import { setupSQLiteDatabase } from "./database.js";

// A service worker's registration scope is its script's directory by default,
// so this is "/" locally and e.g. "/RubyWASM/" on the GitHub Pages site. All
// same-origin resources are resolved against it instead of being hardcoded,
// which keeps the app working when served from a subpath.
const SCOPE = new URL(self.registration.scope).pathname;

const scopeUrl = (path) => new URL(path, self.registration.scope).href;

let db = null;

const initDB = async (progress) => {
  if (db) return db;

  progress?.updateStep("Initializing SQLite database...");
  db = await setupSQLiteDatabase();
  progress?.updateStep("SQLite database created.");

  return db;
};

let vm = null;

const initVM = async (progress, opts = {}) => {
  if (vm) return vm;

  if (!db) {
    await initDB(progress);
  }

  registerSQLiteWasmInterface(self, db);

  let redirectConsole = true;

  vm = await initRailsVM(scopeUrl("app.wasm"), {
    database: { adapter: "sqlite3_wasm" },
    progressCallback: (step) => {
      progress?.updateStep(step);
    },
    outputCallback: (output) => {
      if (!redirectConsole) return;
      progress?.notify(output);
    },
    ...opts,
  });

  // Ensure schema is loaded
  progress?.updateStep("Preparing database...");
  vm.eval("ActiveRecord::Tasks::DatabaseTasks.prepare_all");

  redirectConsole = false;

  return vm;
};

const resetVM = () => {
  vm = null;
};

const installApp = async () => {
  const progress = new Progress();
  await progress.attach(self);

  await initDB(progress);
  await initVM(progress);
};

self.addEventListener("activate", (event) => {
  console.log("[rails-web] Activate Service Worker");
});

self.addEventListener("install", (event) => {
  console.log("[rails-web] Install Service Worker");
  event.waitUntil(
    installApp()
      .then(() => self.skipWaiting())
      .catch((error) => {
        console.error("[rails-web] Service Worker install failed:", error);
        throw error;
      }),
  );
});

const rackHandler = new RackHandler(initVM, { assumeSSL: true });

self.addEventListener("fetch", (event) => {
  // Exact boot file names only. Using endsWith here would also match arbitrary
  // Rails paths that happen to end in "boot" (e.g. /RubyWASM/products/boot),
  // and those would be fetched from the network without the COOP/COEP headers
  // the app needs to boot, breaking the whole app.
  const bootResources = ["/boot.html", "/boot.js", "/rails.sw.js"];
  const requestPath = new URL(event.request.url).pathname;

  // Only treat requests under this worker's scope as boot resources, so a
  // subpath deployment (e.g. /RubyWASM/) matches correctly.
  if (
    requestPath.startsWith(SCOPE) &&
    bootResources.some((r) => requestPath.endsWith(r))
  ) {
    console.log(
      "[rails-web] Fetching boot files from network:",
      event.request.url,
    );
    event.respondWith(fetch(event.request.url, {
      headers: {
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'require-corp',
      },
    }));
    return;
  }

  const viteResources = ["node_modules", "@vite"];

  if (viteResources.find((r) => event.request.url.includes(r))) {
    console.log(
      "[rails-web] Fetching Vite files from network:",
      event.request.url,
    );
    event.respondWith(fetch(event.request.url));
    return;
  }

  // GitHub Pages serves a static 404 for any path it doesn't have a file for
  // and does no SPA-style fallback, so deep links to Rails routes
  // (e.g. /RubyWASM/products/1) 404 on GitHub's side before the service
  // worker can boot Rails for them. For navigations we therefore boot Rails
  // for the requested URL directly (what the app needs at a subpath). If the
  // Rails app itself 404s (an unknown route), fall back to the app shell
  // (index.html -> boot.html) so the user can still launch the app.
  const isNavigation =
    event.request.mode === "navigate" && event.request.method === "GET";

  if (isNavigation) {
    event.respondWith(
      (async () => {
        try {
          const response = await rackHandler.handle(event.request);
          if (response.status === 404) {
            console.warn(
              "[rails-web] Rails returned 404 for navigation, serving app shell:",
              event.request.url,
            );
            return fetch(scopeUrl("index.html"));
          }
          return response;
        } catch (error) {
          console.error(
            "[rails-web] Navigation failed, serving app shell:",
            error,
          );
          return fetch(scopeUrl("index.html"));
        }
      })(),
    );
    return;
  }

  return event.respondWith(rackHandler.handle(event.request));
});

self.addEventListener("message", async (event) => {
  console.log("[rails-web] Received worker message:", event.data);

  if (event.data.type === "reload-rails") {
    const progress = new Progress();
    await progress.attach(self);

    progress.updateStep("Reloading Rails application...");

    resetVM();
    await initVM(progress, { debug: event.data.debug });
  }
});
