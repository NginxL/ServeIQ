import mongoose, { type HydratedDocument } from "mongoose";

import { STAFF_ROLES } from "#utils/constants/finance";

const StaffSchema = new mongoose.Schema<TStaff>(
	{
		active: { default: true, type: Boolean },
		joinedAt: { default: Date.now, type: Date },
		name: { required: true, trim: true, type: String },
		phone: { trim: true, type: String },
		restaurantID: { index: true, lowercase: true, required: true, trim: true, type: String },
		role: { default: "waiter", enum: STAFF_ROLES, lowercase: true, trim: true, type: String },
		salary: { default: 0, min: 0, required: true, type: Number },
	},
	{ timestamps: true }
);

export const StaffMembers = mongoose.models?.staffmembers ?? mongoose.model<TStaff>("staffmembers", StaffSchema);
export type TStaff = HydratedDocument<{
	restaurantID: string;
	name: string;
	role: (typeof STAFF_ROLES)[number];
	phone: string;
	salary: number;
	active: boolean;
	joinedAt: Date;
}>;
