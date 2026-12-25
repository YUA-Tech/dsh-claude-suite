import { FONT_ROUTE, registerFontRoutes } from './lib/server/fonts.js';
import { registerChunkRoutes } from './lib/server/client-chunk.js';
import { installSessionDelete } from './lib/server/session-delete.js';

export { FONT_ROUTE };

// Do not make the entire plugin pending in desktop compositions without webServer.
export const inject = [];

export function apply(ctx) {
  ctx.inject(
    ['connection', 'sessionPersistence', 'agents', 'sessions'],
    deleteCtx => {
      deleteCtx.effect(() => installSessionDelete(deleteCtx), 'claude-suite: delete route');
    },
  );
  registerFontRoutes(ctx);
  registerChunkRoutes(ctx);
}
