# frozen_string_literal: true

# Strips a fixed path prefix from PATH_INFO so that Rails routes match as if
# the app were served at the site root.
#
# This is the inbound counterpart to `Rails.application.config.relative_url_root`,
# which handles the *outbound* side (generated URLs and Propshaft asset paths).
# It is needed because the wasm PWA runs entirely inside a service worker: the
# browser always requests fully-qualified URLs (e.g. /RubyWASM/products), but
# Rails' router only knows how to match /products.
#
# The prefix must match `config.relative_url_root`.
class RelativeUrlRoot
  def initialize(app, prefix)
    @app = app
    @prefix = prefix&.sub(%r{\A/+}, "/")&.sub(%r{/+\z}, "")
  end

  def call(env)
    if @prefix && (path_info = env["PATH_INFO"])
      if path_info == @prefix
        env["PATH_INFO"] = "/"
        env["SCRIPT_NAME"] = "#{env["SCRIPT_NAME"]}#{@prefix}"
      elsif path_info.start_with?("#{@prefix}/")
        env["SCRIPT_NAME"] = "#{env["SCRIPT_NAME"]}#{@prefix}"
        env["PATH_INFO"] = path_info[@prefix.length..]
      end
    end

    @app.call(env)
  end
end
