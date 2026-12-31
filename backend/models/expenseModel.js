import mongoose from "mongoose";

const expenseSchema = new mongoose.Schema({
    description: {
        type: String,
        required: true
    },
    amount: {
        type: Number,
        required: true
    },
    category: {
        type: String,
        required: true,
    },
    date: {
        type: Date,
        required: true
    },
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "user",
        required: true,
    },
    type: {
        type: String,
        default: "expense",
    },
}, {
    timestamps: true
});

// speeds up "this user's records, newest first"
expenseSchema.index({ userId: 1, date: -1 });

const expenseModel = mongoose.models.expense || mongoose.model("expense", expenseSchema);
export default expenseModel;