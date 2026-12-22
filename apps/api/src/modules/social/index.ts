import { Router } from 'express';
import socialRoutes from './routes';

const router = Router();

router.use('/social', socialRoutes);

export default router;
