/**
 * @deprecated Legacy placeholder router. The real, per-user social publishing
 * routes live in `modules/social-publishing/routes.ts` and are the only ones
 * mounted in app.ts. This router is intentionally NOT mounted; it is kept as an
 * empty router so any accidental future mount cannot leak accounts again.
 */
import { Router } from 'express';

const router = Router();

export default router;
