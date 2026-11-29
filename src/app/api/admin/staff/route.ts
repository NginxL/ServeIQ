import mongoose from "mongoose";
import { NextResponse } from "next/server";

import connectDB from "#utils/database/connect";
import { STAFF_ROLES } from "#utils/constants/finance";
import { StaffMembers } from "#utils/database/models/staff";
import { requireAdminSession } from "#utils/helper/authHelper";
import { CatchNextResponse } from "#utils/helper/common";

const parse = (body: Record<string, unknown>) => {
	const name = String(body.name ?? "").trim();
	const role = String(body.role ?? "").toLowerCase();
	const salary = Number(body.salary);
	if (!name) throw { message: "Staff name is required", status: 400 };
	if (!(STAFF_ROLES as readonly string[]).includes(role)) throw { message: "Invalid staff role", status: 400 };
	if (!Number.isFinite(salary) || salary < 0) throw { message: "Salary must be a non-negative number", status: 400 };
	return { active: body.active === undefined ? true : Boolean(body.active), name, phone: String(body.phone ?? "").trim(), role, salary };
};

export async function GET() {
	try {
		const session = await requireAdminSession();
		await connectDB();
		return NextResponse.json(await StaffMembers.find({ restaurantID: session.username }).sort({ active: -1, name: 1 }).lean());
	} catch (err) {
		return CatchNextResponse(err);
	}
}

export async function POST(req: Request) {
	try {
		const session = await requireAdminSession();
		const data = parse(await req.json());
		await connectDB();
		const staff = await new StaffMembers({ ...data, restaurantID: session.username }).save();
		return NextResponse.json(staff, { status: 201 });
	} catch (err) {
		return CatchNextResponse(err);
	}
}

export async function PATCH(req: Request) {
	try {
		const session = await requireAdminSession();
		const body = await req.json();
		if (!mongoose.isValidObjectId(body?.id)) throw { message: "Valid staff id is required", status: 400 };
		const data = parse(body);
		await connectDB();
		const staff = await StaffMembers.findOneAndUpdate({ _id: body.id, restaurantID: session.username }, data, { new: true, runValidators: true }).lean();
		if (!staff) throw { message: "Staff member not found", status: 404 };
		return NextResponse.json(staff);
	} catch (err) {
		return CatchNextResponse(err);
	}
}

export async function DELETE(req: Request) {
	try {
		const session = await requireAdminSession();
		const id = new URL(req.url).searchParams.get("id");
		if (!(id && mongoose.isValidObjectId(id))) throw { message: "Valid staff id is required", status: 400 };
		await connectDB();
		const staff = await StaffMembers.findOneAndDelete({ _id: id, restaurantID: session.username });
		if (!staff) throw { message: "Staff member not found", status: 404 };
		return NextResponse.json({ status: 200 });
	} catch (err) {
		return CatchNextResponse(err);
	}
}

export const dynamic = "force-dynamic";
