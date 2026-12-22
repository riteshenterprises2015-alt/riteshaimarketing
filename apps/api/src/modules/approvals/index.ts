import { Router } from 'express';
import approvalRoutes from './routes';

const router = Router();

router.use('/approvals', approvalRoutes);

export default router;
