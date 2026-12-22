import { Router } from 'express';
import mediaRoutes from './routes';

const router = Router();

router.use('/media', mediaRoutes);

export default router;
