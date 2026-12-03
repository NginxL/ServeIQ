import { beforeEach, describe, expect, it, vi } from "vitest";

const requireAdminSession = vi.fn();
const updateOne = vi.fn();
const revalidatePath = vi.fn();

vi.mock("#utils/helper/authHelper", () => ({ requireAdminSession }));
vi.mock("#utils/database/connect", () => ({ default: vi.fn() }));
vi.mock("#utils/database/models/profile", () => ({ Profiles: { updateOne } }));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("#utils/helper/common", () => ({
	CatchNextResponse: (error: { message?: string; status?: number }) => Response.json({ message: error.message }, { status: error.status ?? 500 }),
}));

const jpeg = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0]).toString("base64")}`;
const png = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString("base64")}`;
const post = async (body: unknown) => {
	const { POST } = await import("./route");
	return POST(new Request("http://localhost/api/admin/avatar", { body: JSON.stringify(body), method: "POST" }));
};

describe("admin avatar route", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		requireAdminSession.mockResolvedValue({ role: "admin", username: "restaurant-a" });
		updateOne.mockResolvedValue({ matchedCount: 1 });
	});

	it("rejects unauthenticated requests", async () => {
		requireAdminSession.mockRejectedValue({ message: "Authentication Required", status: 401 });
		expect((await post({ avatar: jpeg })).status).toBe(401);
		expect(updateOne).not.toHaveBeenCalled();
	});

	it("rejects invalid or oversized payloads", async () => {
		expect((await post({ avatar: 42 })).status).toBe(400);
		expect((await post({ avatar: "https://example.com/a.png" })).status).toBe(400);
		expect((await post({ avatar: "data:image/jpeg;base64,bm90LWpwZWc=" })).status).toBe(400);
		expect((await post({ avatar: `data:image/jpeg;base64,${Buffer.alloc(70 * 1024, 1).toString("base64")}` })).status).toBe(400);
		expect(updateOne).not.toHaveBeenCalled();
	});

	it("saves the avatar for the authenticated restaurant", async () => {
		expect((await post({ avatar: jpeg })).status).toBe(200);
		expect(updateOne).toHaveBeenCalledWith({ restaurantID: "restaurant-a" }, { $set: { avatar: jpeg } });
		expect(revalidatePath).toHaveBeenCalledWith("/restaurant-a");
		expect((await post({ avatar: png })).status).toBe(200);
	});

	it("removes the avatar and reports missing profiles", async () => {
		expect((await post({ avatar: "" })).status).toBe(200);
		expect(updateOne).toHaveBeenCalledWith({ restaurantID: "restaurant-a" }, { $unset: { avatar: "" } });
		updateOne.mockResolvedValue({ matchedCount: 0 });
		expect((await post({ avatar: null })).status).toBe(404);
	});
});
