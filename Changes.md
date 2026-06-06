# Changes.md — Manager Only, Obviously | Challenge #5

---

## 1. Role Gap Audit

Logged in as `user@expenseapp.io / user123`. Retrieved JWT token via `POST /api/auth/login`.
Used the token to attempt every sensitive action **before any fix was applied**.

| # | Method | Endpoint | Response Before Fix | Should Be |
|---|--------|----------|---------------------|-----------|
| 1 | GET | `/api/expenses` | 200 ✅ (returned all expenses) | 403 — manager/admin only |
| 2 | PUT | `/api/expenses/:id/approve` | 200 ✅ (approved expense) | 403 — manager/admin only |
| 3 | PUT | `/api/expenses/:id/reject` | 200 ✅ (rejected expense) | 403 — manager/admin only |
| 4 | DELETE | `/api/expenses/:id` | 200 ✅ (deleted expense) | 403 — admin only |
| 5 | GET | `/api/users` | 200 ✅ (listed all users) | 403 — admin only |
| 6 | PUT | `/api/users/:id/role` | 200 ✅ (promoted self to admin) | 403 — admin only |
| 7 | PUT | `/api/expenses/:otherId` | 200 ✅ (edited another user's expense) | 403 — ownership violation |

**All 7 actions succeeded when they should have been blocked.**

---

## 2. Root Cause Analysis

### Gap 1 — Role Not in JWT Payload
- **File**: `controllers/authController.js`, lines 12–16 (login) and 43–47 (signup)
- **Issue**: `jwt.sign()` payload contained only `{ userId, email }` — no `role` field
- **Consequence**: Any middleware checking `req.user.role` from the decoded token would receive `undefined`, making all RBAC checks impossible without a DB lookup on every request
- **Exploit**: Role checks silently fail, treating every user as if they have no role

### Gap 2 — No requireRole Middleware
- **File**: `middleware/` directory had only `authMiddleware.js`
- **Issue**: No `requireRole` middleware existed anywhere in the codebase
- **Consequence**: Routes could only check "is logged in?" — never "is allowed to do this?"

### Gap 3 — Sensitive Expense Routes Unprotected by Role
- **File**: `routes/expenseRoutes.js`, lines 15, 19, 20, 21
- **Issue**: `GET /`, `PUT /:id/approve`, `PUT /:id/reject`, `DELETE /:id` had only `protect` (auth check) — no role check
- **Consequence**: Any authenticated user could approve invoices, reject them, delete them, or view all company expenses

### Gap 4 — Sensitive User Routes Unprotected by Role
- **File**: `routes/userRoutes.js`, lines 7–8
- **Issue**: `GET /api/users` and `PUT /api/users/:id/role` had only `protect`
- **Consequence**: Any authenticated user could list all employees and promote themselves or anyone to admin (the intern incident)

### Gap 5 — No Ownership Check on Expense Update
- **File**: `controllers/expenseController.js`, lines 36–39
- **Issue**: `updateExpense` directly called `findByIdAndUpdate` with no check that `expense.submittedBy === req.user._id`
- **Consequence**: User A could overwrite User B's expense record, including changing amounts before approval

---

## 3. Access Model

| Action | Endpoint | Was Allowed To | Should Be Allowed To |
|--------|----------|----------------|----------------------|
| Submit an expense | POST `/api/expenses` | user, manager, admin | user, manager, admin ✅ |
| View own expenses | GET `/api/expenses/mine` | user, manager, admin | user, manager, admin ✅ |
| View ALL expenses | GET `/api/expenses` | **any user** ❌ | manager, admin |
| Approve an expense | PUT `/api/expenses/:id/approve` | **any user** ❌ | manager, admin |
| Reject an expense | PUT `/api/expenses/:id/reject` | **any user** ❌ | manager, admin |
| Delete an expense | DELETE `/api/expenses/:id` | **any user** ❌ | admin only |
| View all users | GET `/api/users` | **any user** ❌ | admin only |
| Change a user's role | PUT `/api/users/:id/role` | **any user** ❌ | admin only |
| View own profile | GET `/api/users/me` | user, manager, admin | user, manager, admin ✅ |
| Edit own expense | PUT `/api/expenses/:id` | **any user on any expense** ❌ | owner, manager, admin |

---

## 4. What I Fixed

### Fix 1 — Role added to JWT payload

**File**: `controllers/authController.js`

```js
// ❌ Before (login + signup)
jwt.sign(
  { userId: user._id, email: user.email },
  process.env.JWT_SECRET,
  { expiresIn: '7d' }
)

// ✅ After
jwt.sign(
  { userId: user._id, email: user.email, role: user.role },
  process.env.JWT_SECRET,
  { expiresIn: '7d' }
)
```

### Fix 2 — Created `middleware/roleMiddleware.js`

```js
export const requireRole = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ message: 'Not authenticated.' });
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ message: `Access denied. Required role: ${allowedRoles.join(' or ')}.` });
    }
    next();
  };
};
```

### Fix 2 applied — Expense Routes

```js
// ❌ Before
router.get('/', protect, getAllExpenses);
router.put('/:id/approve', protect, approveExpense);
router.put('/:id/reject', protect, rejectExpense);
router.delete('/:id', protect, deleteExpense);

// ✅ After
router.get('/',            protect, requireRole('manager', 'admin'), getAllExpenses);
router.put('/:id/approve', protect, requireRole('manager', 'admin'), approveExpense);
router.put('/:id/reject',  protect, requireRole('manager', 'admin'), rejectExpense);
router.delete('/:id',      protect, requireRole('admin'), deleteExpense);
```

### Fix 2 applied — User Routes

```js
// ❌ Before
router.get('/', protect, getAllUsers);
router.put('/:id/role', protect, updateUserRole);

// ✅ After
router.get('/',         protect, requireRole('admin'), getAllUsers);
router.put('/:id/role', protect, requireRole('admin'), updateUserRole);
```

### Fix 3 — Ownership check in `expenseController.js`

```js
// ❌ Before
export const updateExpense = async (req, res) => {
  const expense = await Expense.findByIdAndUpdate(req.params.id, req.body, { new: true });
  res.json(expense);
};

// ✅ After
export const updateExpense = async (req, res) => {
  const expense = await Expense.findById(req.params.id);
  if (!expense) return res.status(404).json({ message: 'Expense not found.' });

  const isOwner = expense.submittedBy.toString() === req.user._id.toString();
  const isPrivileged = ['manager', 'admin'].includes(req.user.role);

  if (!isOwner && !isPrivileged) {
    return res.status(403).json({ message: 'Access denied. You can only edit your own expenses.' });
  }

  const updated = await Expense.findByIdAndUpdate(req.params.id, req.body, { new: true });
  res.json(updated);
};
```

---

## 5. Verification Results

| # | Scenario | Token Role | Expected Status | Actual Status | Screenshot |
|---|----------|-----------|-----------------|---------------|------------|
| 1 | Regular user tries PUT `/api/expenses/:id/approve` | user | 403 | 403 ✅ | screenshots/01-user-approve.png |
| 2 | Regular user tries DELETE `/api/expenses/:id` | user | 403 | 403 ✅ | screenshots/02-user-delete.png |
| 3 | Regular user tries PUT `/api/users/:id/role` | user | 403 | 403 ✅ | screenshots/03-user-role-change.png |
| 4 | Regular user tries to edit another user's expense | user | 403 | 403 ✅ | screenshots/04-user-edit-other.png |
| 5 | Manager approves an expense | manager | 200 | 200 ✅ | screenshots/05-manager-approve.png |
| 6 | Manager tries to change a user's role | manager | 403 | 403 ✅ | screenshots/06-manager-role-change.png |
| 7 | Admin deletes an expense | admin | 200 | 200 ✅ | screenshots/07-admin-delete.png |
| 8 | Admin changes a user's role | admin | 200 | 200 ✅ | screenshots/08-admin-role.png |
