import { Router } from 'express';
import analyticsRoutes from './routes';

const router = Router();

router.use('/analytics', analyticsRoutes);

export default router;
