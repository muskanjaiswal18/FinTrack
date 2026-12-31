import rateLimit from 'express-rate-limit';

// each route gets its own counter: 10 tries per 15 minutes per IP
export const limiter = () => rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    message: { success: false, message: "Too many attempts. Try again in 15 minutes." }
});