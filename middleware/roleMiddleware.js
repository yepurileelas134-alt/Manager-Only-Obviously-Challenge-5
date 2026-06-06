// middleware/roleMiddleware.js
// Fix 2 — Factory function that returns a middleware for the specified role(s)

/**
 * requireRole(...allowedRoles)
 * Usage: requireRole('manager', 'admin') or requireRole('admin')
 *
 * Must be applied AFTER protect (authMiddleware) so req.user is set.
 * Returns 401 if not authenticated.
 * Returns 403 if authenticated but role not in allowedRoles.
 */
export const requireRole = (...allowedRoles) => {
  return (req, res, next) => {
    // Guard: auth middleware must run first
    if (!req.user) {
      return res.status(401).json({ message: 'Not authenticated.' });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        message: `Access denied. Required role: ${allowedRoles.join(' or ')}.`
      });
    }

    next();
  };
};
