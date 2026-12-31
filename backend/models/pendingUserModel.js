import mongoose from "mongoose";

// signups waiting for OTP; MongoDB deletes them after expiresAt
const schema = new mongoose.Schema({
    email: { type: String, required: true, unique: true },
    name: String,
    password: String,
    otpHash: String,
    attempts: { type: Number, default: 0 },
    sentAt: Date,
    expiresAt: { type: Date, expires: 0 }
});

export default mongoose.model("pendingUser", schema);