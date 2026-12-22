import { Router } from 'express';
import whatsappRoutes from './routes';

const router = Router();

router.use('/whatsapp', whatsappRoutes);

export default router;
