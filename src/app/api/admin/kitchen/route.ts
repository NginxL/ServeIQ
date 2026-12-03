import mongoose from "mongoose";
import { NextResponse } from "next/server";

import connectDB from "#utils/database/connect";
import { Accounts } from "#utils/database/models/account";
import { Kitchens } from "#utils/database/models/kitchen";
import { requireAdminSession } from "#utils/helper/authHelper";
import { CatchNextResponse } from "#utils/helper/common";

const parseCredentials = (body: Record<string, unknown>, required: boolean) => {
	const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : undefined;
	const password = typeof body.password === "string" ? body.password : undefined;
	if (required && !username) throw { message: "Kitchen username is required", status: 400 };
	if (required && !password) throw { message: "Kitchen password is required", status: 400 };
	if (username !== undefined && !username) throw { message: "Kitchen username is required", status: 400 };
	if (password !== undefined && password.length < 6) throw { message: "Kitchen password must be at least 6 characters long", status: 400 };
	return { password, username };
};

export async function GET() {
	try {
		const session = await requireAdminSession();
		await connectDB();
		return NextResponse.json(await Kitchens.find({ restaurantID: session.username }).select("-password").sort({ username: 1 }).lean());
	} catch (err) {
		return CatchNextResponse(err);
	}
}

export async function POST(req: Request) {
	try {
		const session = await requireAdminSession();
		const { username, password } = parseCredentials(await req.json(), true);
		await connectDB();
		if (await Kitchens.exists({ username })) throw { message: "That kitchen username is already in use", status: 409 };
		const kitchen = await new Kitchens({ password, restaurantID: session.username, username }).save();
		return NextResponse.json({ _id: kitchen._id, restaurantID: kitchen.restaurantID, username: kitchen.username }, { status: 201 });
	} catch (err) {
		return CatchNextResponse(err);
	}
}

export async function PATCH(req: Request) {
	try {
		const session = await requireAdminSession();
		const body = await req.json();
		if (!mongoose.isValidObjectId(body?.id)) throw { message: "Valid kitchen id is required", status: 400 };
		const { username, password } = parseCredentials(body, false);
		if (!(username || password)) throw { message: "Nothing to update", status: 400 };
		await connectDB();
		const kitchen = await Kitchens.findOne({ _id: body.id, restaurantID: session.username });
		if (!kitchen) throw { message: "Kitchen login not found", status: 404 };
		if (username && (await Kitchens.exists({ _id: { $ne: kitchen._id }, username }))) throw { message: "That kitchen username is already in use", status: 409 };
		if (username) kitchen.username = username;
		if (password) kitchen.password = password;
		await kitchen.save();
		return NextResponse.json({ _id: kitchen._id, restaurantID: kitchen.restaurantID, username: kitchen.username });
	} catch (err) {
		return CatchNextResponse(err);
	}
}

export async function DELETE(req: Request) {
	try {
		const session = await requireAdminSession();
		const id = new URL(req.url).searchParams.get("id");
		if (!mongoose.isValidObjectId(id)) throw { message: "Valid kitchen id is required", status: 400 };
		await connectDB();
		const kitchen = await Kitchens.findOneAndDelete({ _id: id, restaurantID: session.username });
		if (!kitchen) throw { message: "Kitchen login not found", status: 404 };
		await Accounts.updateOne({ username: session.username }, { $pull: { kitchens: kitchen._id } });
		return NextResponse.json({ status: 200 });
	} catch (err) {
		return CatchNextResponse(err);
	}
}

export const dynamic = "force-dynamic";
