import { Router } from 'express';
import adsRoutes from './routes';

const router = Router();

router.use('/ads', adsRoutes);

export default router;
