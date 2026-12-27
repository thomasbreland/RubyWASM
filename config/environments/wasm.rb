# frozen_string_literal: true

require_relative "production"

Rails.application.configure do
  config.enable_reloading = false

  config.assume_ssl = false
  config.force_ssl  = false

  # FIXME: Tags are not being reset right now
  config.log_tags = []

  if ENV["DEBUG"] == "1"
    config.consider_all_requests_local = true
    config.action_dispatch.show_exceptions = :none
    config.log_level = :debug
    config.logger = Logger.new($stdout)
  end

  config.cache_store = :memory_store

  # The PWA is deployed to a GitHub Pages project site (e.g.
  # https://thomasbreland.github.io/RubyWASM/), so every browser request
  # carries the /RubyWASM prefix. Two pieces handle this:
  #
  #   1. `config.relative_url_root` — the OUTBOUND side. Rails adds the prefix
  #      to generated URLs (link_to, redirect_to, etc.) and Propshaft prefixes
  #      asset paths with it.
  #   2. RelativeUrlRoot middleware — the INBOUND side. It strips the prefix
  #      from incoming PATH_INFO so the router matches /products instead of
  #      /RubyWASM/products.
  #
  # Hardcoded (rather than ENV-driven) because ENV vars are not available
  # inside the compiled Wasm module.
  config.relative_url_root = "/RubyWASM"
  require_relative "../../lib/relative_url_root"
  # Must run before ActionDispatch::Static / Rack::Sendfile so that static
  # files and assets (served from the top of the stack) also get the prefix
  # stripped from PATH_INFO.
  config.middleware.insert_before(0, RelativeUrlRoot, "/RubyWASM")

  if config.respond_to?(:active_job)
    config.active_job.queue_adapter = :inline
  end

  # production.rb wires solid_queue to a dedicated `:queue` database role that
  # does not exist in the `wasm` database configuration (which uses a single
  # `nulldb`/`sqlite3_wasm` connection). Clear the connection so SolidQueue's
  # models do not try to establish a missing connection at boot.
  config.solid_queue.connects_to = nil if config.respond_to?(:solid_queue)

  if config.respond_to?(:action_mailer)
    config.action_mailer.delivery_method = :null
  end

  if config.respond_to?(:active_storage)
    config.active_storage.variant_processor = :null
  end

  # Do not use the same secret key base in a local app (for security reasons)
  config.secret_key_base = "wasm-secret"
  # Use a different session cookie name to avoid conflicts
  config.session_store :cookie_store, key: "_local_session"
end
