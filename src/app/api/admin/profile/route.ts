import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import connectDB from "#utils/database/connect";
import { Profiles } from "#utils/database/models/profile";
import { requireAdminSession } from "#utils/helper/authHelper";
import { CatchNextResponse } from "#utils/helper/common";

export async function POST(req: Request) {
	try {
		const session = await requireAdminSession();
		const body = (await req.json().catch(() => null)) as { name?: unknown; address?: unknown } | null;

		if (!body || typeof body.name !== "string") throw { message: "Restaurant name is required", status: 400 };
		const name = body.name.trim();
		if (!name || name.length > 80) throw { message: "Restaurant name must be 1-80 characters", status: 400 };
		if (body.address !== undefined && typeof body.address !== "string") throw { message: "Invalid address", status: 400 };
		const address = body.address?.trim();
		if (address && address.length > 200) throw { message: "Address must be under 200 characters", status: 400 };

		const update: { name: string; address?: string } = { name };
		if (address !== undefined) update.address = address;

		await connectDB();
		const result = await Profiles.updateOne({ restaurantID: session.username }, { $set: update });
		if (result.matchedCount === 0) throw { message: "Profile not found", status: 404 };
		revalidatePath(`/${session.username}`);
		return NextResponse.json({ message: "Restaurant details updated" });
	} catch (err) {
		return CatchNextResponse(err);
	}
}

export const dynamic = "force-dynamic";
