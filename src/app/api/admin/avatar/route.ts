import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import connectDB from "#utils/database/connect";
import { Profiles } from "#utils/database/models/profile";
import { requireAdminSession } from "#utils/helper/authHelper";
import { CatchNextResponse } from "#utils/helper/common";

const DATA_URL = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/;
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MAX_BYTES = 64 * 1024;

export async function POST(req: Request) {
	try {
		const session = await requireAdminSession();
		const body = (await req.json().catch(() => null)) as { avatar?: unknown } | null;
		const avatar = body?.avatar;
		await connectDB();

		if (avatar === null || avatar === "") {
			const result = await Profiles.updateOne({ restaurantID: session.username }, { $unset: { avatar: "" } });
			if (result.matchedCount === 0) throw { message: "Profile not found", status: 404 };
			revalidatePath(`/${session.username}`);
			return NextResponse.json({ message: "Avatar removed" });
		}

		const match = typeof avatar === "string" && avatar.length <= 100_000 ? DATA_URL.exec(avatar) : null;
		if (!match) throw { message: "Invalid avatar image", status: 400 };
		const bytes = Buffer.from(match[2], "base64");
		const isJpeg = match[1] === "jpeg" && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
		const isPng = match[1] === "png" && bytes.subarray(0, 8).equals(PNG_MAGIC);
		if (!bytes.length || bytes.length > MAX_BYTES || !(isJpeg || isPng)) throw { message: "Invalid avatar image", status: 400 };

		// shortcut: no pixel-dimension check; client resizes to 256px JPEG, 64KB cap, admin-only. Add dimension parsing or object storage if uploads leave the admin trust boundary.
		const result = await Profiles.updateOne({ restaurantID: session.username }, { $set: { avatar } });
		if (result.matchedCount === 0) throw { message: "Profile not found", status: 404 };
		revalidatePath(`/${session.username}`);
		return NextResponse.json({ message: "Avatar updated" });
	} catch (err) {
		return CatchNextResponse(err);
	}
}
