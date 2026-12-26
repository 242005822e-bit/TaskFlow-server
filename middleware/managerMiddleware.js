
export default function managerMiddleware(req, res, next) {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: "Authentication required.",
    });
  }

  if (!["admin", "manager"].includes(req.user.role)) {
    return res.status(403).json({
      success: false,
      message: "Access denied. Manager privileges required.",
    });
  }

  next();
}
