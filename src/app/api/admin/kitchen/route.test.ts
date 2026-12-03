import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
	const kitchenSave = vi.fn();
	const Kitchens = Object.assign(
		vi.fn(function (doc: Record<string, unknown>) {
			return { ...doc, _id: "507f1f77bcf86cd799439011", save: kitchenSave };
		}),
		{
			exists: vi.fn(),
			find: vi.fn(),
			findOne: vi.fn(),
			findOneAndDelete: vi.fn(),
		}
	);
	return { accountUpdateOne: vi.fn(), Kitchens, kitchenSave, requireAdminSession: vi.fn() };
});

vi.mock("#utils/helper/authHelper", () => ({ requireAdminSession: mocks.requireAdminSession }));
vi.mock("#utils/database/connect", () => ({ default: vi.fn() }));
vi.mock("#utils/helper/common", () => ({
	CatchNextResponse: (error: { message?: string; status?: number }) => Response.json({ message: error.message }, { status: error.status ?? 500 }),
}));
vi.mock("#utils/database/models/kitchen", () => ({ Kitchens: mocks.Kitchens }));
vi.mock("#utils/database/models/account", () => ({ Accounts: { updateOne: mocks.accountUpdateOne } }));

const route = () => import("./route");
const id = "507f1f77bcf86cd799439011";
const post = (body: Record<string, unknown>) => new Request("http://localhost/api/admin/kitchen", { body: JSON.stringify(body), method: "POST" });

describe("kitchen login management", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.requireAdminSession.mockResolvedValue({ role: "admin", username: "restaurant-a" });
	});

	it("lists kitchen logins scoped to the restaurant", async () => {
		mocks.Kitchens.find.mockReturnValue({ select: () => ({ sort: () => ({ lean: async () => [{ _id: id, username: "line-cook" }] }) }) });
		const { GET } = await route();
		const response = await GET();
		expect(mocks.Kitchens.find).toHaveBeenCalledWith({ restaurantID: "restaurant-a" });
		expect(await response.json()).toEqual([{ _id: id, username: "line-cook" }]);
	});

	it("creates a normalized kitchen login without returning the password", async () => {
		mocks.Kitchens.exists.mockResolvedValue(null);
		mocks.kitchenSave.mockResolvedValue({ _id: id, restaurantID: "restaurant-a", username: "line-cook" });
		const { POST } = await route();
		const response = await POST(post({ password: "secret1", username: " Line-Cook " }));
		expect(response.status).toBe(201);
		expect(mocks.Kitchens).toHaveBeenCalledWith({ password: "secret1", restaurantID: "restaurant-a", username: "line-cook" });
		expect(await response.json()).toEqual({ _id: id, restaurantID: "restaurant-a", username: "line-cook" });
	});

	it("rejects duplicate usernames and short passwords", async () => {
		mocks.Kitchens.exists.mockResolvedValue({ _id: id });
		const { POST } = await route();
		expect((await POST(post({ password: "secret1", username: "line-cook" }))).status).toBe(409);
		expect((await POST(post({ password: "123", username: "second-cook" }))).status).toBe(400);
	});

	it("updates username and password within the restaurant", async () => {
		const kitchen = { _id: id, password: "hashed", restaurantID: "restaurant-a", save: mocks.kitchenSave, username: "old-cook" };
		mocks.Kitchens.findOne.mockResolvedValue(kitchen);
		mocks.Kitchens.exists.mockResolvedValue(null);
		const { PATCH } = await route();
		const response = await PATCH(post({ id, password: "newsecret", username: "new-cook" }));
		expect(response.status).toBe(200);
		expect(kitchen.username).toBe("new-cook");
		expect(kitchen.password).toBe("newsecret");
		expect(mocks.kitchenSave).toHaveBeenCalled();
	});

	it("deletes a login and unlinks it from the account", async () => {
		mocks.Kitchens.findOneAndDelete.mockResolvedValue({ _id: id });
		const { DELETE } = await route();
		const response = await DELETE(new Request(`http://localhost/api/admin/kitchen?id=${id}`));
		expect(response.status).toBe(200);
		expect(mocks.Kitchens.findOneAndDelete).toHaveBeenCalledWith({ _id: id, restaurantID: "restaurant-a" });
		expect(mocks.accountUpdateOne).toHaveBeenCalledWith({ username: "restaurant-a" }, { $pull: { kitchens: id } });
	});
});
