import mongoose from "mongoose";
import { NextResponse } from "next/server";

import connectDB from "#utils/database/connect";
import { EXPENSE_CATEGORIES } from "#utils/constants/finance";
import { Expenses } from "#utils/database/models/expense";
import { requireAdminSession } from "#utils/helper/authHelper";
import { CatchNextResponse } from "#utils/helper/common";

export async function POST(req: Request) {
	try {
		const session = await requireAdminSession();
		const body = await req.json();
		const title = String(body?.title ?? "").trim();
		const category = String(body?.category ?? "other").toLowerCase();
		const amount = Number(body?.amount);
		const date = body?.date ? new Date(body.date) : new Date();
		if (!title) throw { message: "Expense title is required", status: 400 };
		if (!(EXPENSE_CATEGORIES as readonly string[]).includes(category)) throw { message: "Invalid expense category", status: 400 };
		if (!Number.isFinite(amount) || amount <= 0) throw { message: "Amount must be greater than zero", status: 400 };
		if (Number.isNaN(date.getTime())) throw { message: "Invalid date", status: 400 };
		await connectDB();
		const expense = await new Expenses({ amount, category, date, restaurantID: session.username, title }).save();
		return NextResponse.json(expense, { status: 201 });
	} catch (err) {
		return CatchNextResponse(err);
	}
}

export async function DELETE(req: Request) {
	try {
		const session = await requireAdminSession();
		const id = new URL(req.url).searchParams.get("id");
		if (!(id && mongoose.isValidObjectId(id))) throw { message: "Valid expense id is required", status: 400 };
		await connectDB();
		const expense = await Expenses.findOneAndDelete({ _id: id, restaurantID: session.username });
		if (!expense) throw { message: "Expense not found", status: 404 };
		return NextResponse.json({ status: 200 });
	} catch (err) {
		return CatchNextResponse(err);
	}
}

export const dynamic = "force-dynamic";
