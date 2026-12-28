import * as v from 'valibot';

// The typed env schema (probed by the plugin from the project root).
// `server` vars come through `virtual:solid-env/server` and are read at boot;
// `client` vars carry the public VITE_ prefix and are baked into the bundle.
export default {
  server: {},
  client: {
    VITE_APP_NAME: v.optional(v.pipe(v.string(), v.minLength(1)), 'Cards Against Key'),
  },
};
