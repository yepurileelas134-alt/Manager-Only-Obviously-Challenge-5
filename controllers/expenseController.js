import Expense from '../models/Expense.js';

// @desc    Get all expenses
// @route   GET /api/expenses
// @access  Protected (Should be manager/admin-only)
export const getAllExpenses = async (req, res) => {
  const expenses = await Expense.find({}).populate('submittedBy', 'name email');
  res.json(expenses);
};

// @desc    Get current user's expenses
// @route   GET /api/expenses/mine
// @access  Protected
export const getMyExpenses = async (req, res) => {
  const expenses = await Expense.find({ submittedBy: req.user._id });
  res.json(expenses);
};

// @desc    Create new expense
// @route   POST /api/expenses
// @access  Protected
export const createExpense = async (req, res) => {
  const { title, amount, category } = req.body;
  const expense = await Expense.create({
    title,
    amount,
    category,
    submittedBy: req.user._id
  });
  res.status(201).json(expense);
};

// @desc    Update an expense
// @route   PUT /api/expenses/:id
// @access  Protected — owner, manager, or admin only
export const updateExpense = async (req, res) => {
  const expense = await Expense.findById(req.params.id);

  if (!expense) {
    return res.status(404).json({ message: 'Expense not found.' });
  }

  // Fix 3 — Ownership check: only the submitter OR a privileged role may edit
  const isOwner = expense.submittedBy.toString() === req.user._id.toString();
  const isPrivileged = ['manager', 'admin'].includes(req.user.role);

  if (!isOwner && !isPrivileged) {
    return res.status(403).json({ message: 'Access denied. You can only edit your own expenses.' });
  }

  const updated = await Expense.findByIdAndUpdate(req.params.id, req.body, { new: true });
  res.json(updated);
};

// @desc    Approve an expense
// @route   PUT /api/expenses/:id/approve
// @access  Protected (Should be manager/admin-only)
export const approveExpense = async (req, res) => {
  const expense = await Expense.findByIdAndUpdate(
    req.params.id, 
    { status: 'approved' }, 
    { new: true }
  );
  res.json(expense);
};

// @desc    Reject an expense
// @route   PUT /api/expenses/:id/reject
// @access  Protected (Should be manager/admin-only)
export const rejectExpense = async (req, res) => {
  const expense = await Expense.findByIdAndUpdate(
    req.params.id, 
    { status: 'rejected' }, 
    { new: true }
  );
  res.json(expense);
};

// @desc    Delete an expense
// @route   DELETE /api/expenses/:id
// @access  Protected (Should be admin-only)
export const deleteExpense = async (req, res) => {
  const expense = await Expense.findByIdAndDelete(req.params.id);
  res.json({ message: 'Expense removed' });
};
