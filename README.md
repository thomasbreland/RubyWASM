# README

Example of [wasmify-rails](https://github.com/palkan/wasmify-rails) using the [Getting Started with Rails](https://guides.rubyonrails.org/getting_started.html) example project.

## Issues encountered and resolved

- Some build output relies on hardcoded paths. If you move the repo, just delete the build folder and rebuild.
- [wasi-vfs](https://github.com/kateinoigakukun/wasi-vfs) may need to be installed and upgraded at various points, which the wasmify-rails documentation does not seem to highlight much
- Had to exclude gem "image_processing", "~> 1.2" from wasm group
- bigdecimal kept being included even though ignored, so downgraded Ruby versions to 3.3.6 from 3.4.2 and that seems to have resolve it; may revisit this later to ensure it was the actual cause (see link below)
- Had to add COOP and COEP headers in service worker because GitHub Pages does not have them
- Had to remove ActionText rich text due to nokogiri error in WASM (TODO: revisit after last gem update)

Possibly relevant to bigdecimal / Ruby version issue: https://github.com/ruby/bigdecimal/issues/289

## Notes

- Ensure that branch name in ci.yml matches branch name in origin
- Changed Dependabot frequency to monthly

## Build and run instructions

1. Skip [rails wasmify:install](https://github.com/palkan/wasmify-rails?tab=readme-ov-file#step-1-binrails-wasmifyinstall) because the relevant environment and configuration files are in source control
1. `rails wasmify:build:core` produce build used for build validation step
1. `rails wasmify:build:core:verify` check it
1. `rails wasmify:pack:core` pack into a Wasm module
1. `rails wasmify:pack:core:verify` check it
1. Skip [rails wasmify:pwa](https://github.com/palkan/wasmify-rails?tab=readme-ov-file#step-4-binrails-wasmifypwa) because the web application files had to be modified so they are committed to the repo
1. `bundle exec rails wasmify:build` doing these two again without ":core"
1. `bundle exec rails wasmify:pack` is really just to make sure that `app.wasm` is in `public/`
1. `yarn --cwd ./pwa/ install`
1. `yarn --cwd ./pwa/ run build` or `yarn --cwd ./pwa/ run dev`

## Known issues

- Could not get to run in LibreWolf/Firefox, but can run in Edge/Chrome (may just be a setting I need to change on my own systems)
- It may be necessary to manually unregister the service worker after some updates; the fix for this is easy, but just be aware that the service worker produced automatically may not have the best update handling
- Email does not work, but that is a known limitation of wasmify-rails and is arguably by design

## Deploying to a GitHub Pages subpath

The app can be served from a project subpath (e.g. `https://user.github.io/MyApp/`)
instead of the site root. The pieces that make this work:

1. **Vite `base`** — `pwa/vite.config.js` reads `GH_PAGES_BASE_URL` (set in `.github/workflows/pages.yml`) so all built asset URLs are prefixed with the subpath. Leave it unset for local/root deployments.
2. **Boot page** — `pwa/boot.js` uses `import.meta.env.BASE_URL` for the service worker URL and its registration scope, so the worker is scoped to the subpath.
3. **Service worker** — `pwa/rails.sw.js` resolves `app.wasm` and the boot files against `self.registration.scope` instead of hardcoded root paths, and routes navigations to Rails so deep links work.
4. **Rails side** — `config/environments/wasm.rb` sets `config.relative_url_root` (outbound URLs/asset paths get the prefix) and installs the `RelativeUrlRoot` middleware (`lib/relative_url_root.rb`) as the first middleware in the stack (inbound: strips the prefix from `PATH_INFO` so the router matches). Both must be set in the `wasm` environment file because environment variables are not available inside the compiled Wasm module.
5. **Deep links** — `pwa/public/404.html` is served by GitHub Pages for paths it has no file for; it redirects to the boot page so the service worker can boot Rails for the originally requested URL.
