import express from 'express';
import { 
  getAllExpenses, 
  getMyExpenses, 
  createExpense, 
  updateExpense, 
  approveExpense, 
  rejectExpense, 
  deleteExpense 
} from '../controllers/expenseController.js';
import { protect } from '../middleware/authMiddleware.js';
import { requireRole } from '../middleware/roleMiddleware.js';

const router = express.Router();

// ✅ Fix 2 applied — requireRole enforces the access model on every sensitive route

router.get('/',           protect, requireRole('manager', 'admin'), getAllExpenses);   // manager, admin only
router.get('/mine',       protect, getMyExpenses);                                     // any authenticated user
router.post('/',          protect, createExpense);                                     // any authenticated user
router.put('/:id',        protect, updateExpense);                                     // ownership check in controller
router.put('/:id/approve', protect, requireRole('manager', 'admin'), approveExpense); // manager, admin only
router.put('/:id/reject',  protect, requireRole('manager', 'admin'), rejectExpense);  // manager, admin only
router.delete('/:id',     protect, requireRole('admin'), deleteExpense);              // admin only

export default router;
