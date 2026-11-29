import mongoose, { type HydratedDocument } from "mongoose";

import { EXPENSE_CATEGORIES } from "#utils/constants/finance";

const ExpenseSchema = new mongoose.Schema<TExpense>(
	{
		amount: { min: 0, required: true, type: Number },
		category: { default: "other", enum: EXPENSE_CATEGORIES, lowercase: true, trim: true, type: String },
		date: { default: Date.now, type: Date },
		restaurantID: { index: true, lowercase: true, required: true, trim: true, type: String },
		title: { maxlength: 120, required: true, trim: true, type: String },
	},
	{ timestamps: true }
);

export const Expenses = mongoose.models?.expenses ?? mongoose.model<TExpense>("expenses", ExpenseSchema);
export type TExpense = HydratedDocument<{
	restaurantID: string;
	title: string;
	category: (typeof EXPENSE_CATEGORIES)[number];
	amount: number;
	date: Date;
}>;
