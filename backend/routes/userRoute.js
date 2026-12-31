import express from 'express';
import { getCurrentUser, loginUser, registerUser, updatePassword, updateProfile, verifyOtp } from '../controllers/userController.js';
import authMiddleware from '../middleware/auth.js';

import { limiter } from '../middleware/rateLimit.js';

const userRouter = express.Router();

userRouter.post("/register", limiter(), registerUser);
userRouter.post("/verify-otp", limiter(), verifyOtp);
userRouter.post("/login", limiter(), loginUser);

// protected Routes
userRouter.get("/me", authMiddleware, getCurrentUser);
userRouter.put("/profile", authMiddleware, updateProfile);
userRouter.put("/password", authMiddleware, updatePassword);

export default userRouter;