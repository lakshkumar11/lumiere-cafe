import { ApiError } from "./ApiError.js";

export const globalErrorHandler = (err, req, res, next) => {
  // 1. Is this an error I threw intentionally? (e.g., throw new ApiError(400, "Bad email"))
  if (err instanceof ApiError) {
    return res.status(err.statusCode).json({
      success: false,
      code: err.code,
      message: err.message,
    });
  }

  if (err.type === "entity.parse.failed") {
    return res
      .status(400)
      .json({
        success: false,
        code: "BAD_JSON",
        message: "Invalid JSON body.",
      });
  }

  // 2. Oh no, it's NOT an ApiError. It's a real crash (e.g., database went down, syntax error)
  console.error("🔥 CRITICAL SERVER BUG:", err);

  return res.status(500).json({
    success: false,
    code: "INTERNAL_SERVER_ERROR",
    message: "Something went terribly wrong on our end.",
  });
};
