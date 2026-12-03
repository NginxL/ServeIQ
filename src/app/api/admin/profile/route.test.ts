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

const post = async (body: unknown) => {
	const { POST } = await import("./route");
	return POST(new Request("http://localhost/api/admin/profile", { body: JSON.stringify(body), method: "POST" }));
};

describe("admin profile route", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		requireAdminSession.mockResolvedValue({ role: "admin", username: "restaurant-a" });
		updateOne.mockResolvedValue({ matchedCount: 1 });
	});

	it("rejects unauthenticated requests", async () => {
		requireAdminSession.mockRejectedValue({ message: "Authentication Required", status: 401 });
		expect((await post({ name: "Lahore Food House" })).status).toBe(401);
		expect(updateOne).not.toHaveBeenCalled();
	});

	it("rejects invalid names and addresses", async () => {
		expect((await post(null)).status).toBe(400);
		expect((await post({})).status).toBe(400);
		expect((await post({ name: 42 })).status).toBe(400);
		expect((await post({ name: "   " })).status).toBe(400);
		expect((await post({ name: "a".repeat(81) })).status).toBe(400);
		expect((await post({ name: "Lahore Food House", address: 42 })).status).toBe(400);
		expect((await post({ name: "Lahore Food House", address: "a".repeat(201) })).status).toBe(400);
		expect(updateOne).not.toHaveBeenCalled();
	});

	it("saves the name and address for the authenticated restaurant", async () => {
		expect((await post({ name: "  Lahore Food House ", address: " Islamabad, Pakistan " })).status).toBe(200);
		expect(updateOne).toHaveBeenCalledWith({ restaurantID: "restaurant-a" }, { $set: { name: "Lahore Food House", address: "Islamabad, Pakistan" } });
		expect(revalidatePath).toHaveBeenCalledWith("/restaurant-a");
	});

	it("leaves the address untouched when omitted and allows clearing it", async () => {
		expect((await post({ name: "Lahore Food House" })).status).toBe(200);
		expect(updateOne).toHaveBeenLastCalledWith({ restaurantID: "restaurant-a" }, { $set: { name: "Lahore Food House" } });
		expect((await post({ name: "Lahore Food House", address: "" })).status).toBe(200);
		expect(updateOne).toHaveBeenLastCalledWith({ restaurantID: "restaurant-a" }, { $set: { name: "Lahore Food House", address: "" } });
	});

	it("reports missing profiles", async () => {
		updateOne.mockResolvedValue({ matchedCount: 0 });
		expect((await post({ name: "Lahore Food House" })).status).toBe(404);
		expect(revalidatePath).not.toHaveBeenCalled();
	});
});
