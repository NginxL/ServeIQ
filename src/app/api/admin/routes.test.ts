import { beforeEach, describe, expect, it, vi } from "vitest";

const requireAdminSession = vi.fn();
const requireStaffSession = vi.fn();
const tableSave = vi.fn();
const Tables = vi.fn().mockImplementation(() => ({ save: tableSave }));
const orderFind = vi.fn();
const orderFindById = vi.fn();
const orderUpdateOne = vi.fn();
const orderSave = vi.fn();
const publish = vi.fn();
let kitchenOrder: {
	_id: string;
	held: boolean;
	notes?: string;
	priority: string;
	products: Array<{ _id: string; adminApproved: boolean; prepared: boolean }>;
	restaurantID: string;
	save: ReturnType<typeof vi.fn>;
	state: string;
	stockReserved: boolean;
};

vi.mock("#utils/helper/authHelper", () => ({ requireAdminSession, requireStaffSession }));
vi.mock("#utils/database/connect", () => ({ default: vi.fn() }));
vi.mock("#utils/helper/common", () => ({
	CatchNextResponse: (error: { message?: string; status?: number }) => Response.json({ message: error.message }, { status: error.status ?? 500 }),
}));
vi.mock("#utils/database/models/table", () => ({ Tables }));
vi.mock("#utils/database/models/account", () => ({ Accounts: { updateOne: vi.fn() } }));
vi.mock("#utils/database/models/order", () => ({
	KITCHEN_ACTIONS: ["preparing", "ready", "complete", "itemToggle", "hold", "unhold", "rush", "normal", "note", "rejectOnActive"],
	ORDER_ACTIONS: ["accept", "preparing", "ready", "complete", "reject", "rejectOnActive", "itemToggle", "hold", "unhold", "rush", "normal", "note"],
	Orders: { find: orderFind, findById: orderFindById, updateOne: orderUpdateOne },
}));
vi.mock("#utils/database/helper/order", () => ({ flattenOrderProducts: (order: unknown) => order }));
vi.mock("#utils/database/helper/inventory", () => ({ getStockRequirements: vi.fn(), releaseStock: vi.fn() }));
vi.mock("#utils/realtime/bus", () => ({ publish }));

describe("admin table and kitchen route scoping", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		requireAdminSession.mockResolvedValue({ role: "admin", username: "restaurant-a" });
		requireStaffSession.mockResolvedValue({ role: "kitchen", username: "restaurant-a" });
		tableSave.mockResolvedValue({ name: "Table 1", username: "one", restaurantID: "restaurant-a" });
		orderFind.mockReturnValue({ populate: () => ({ populate: () => ({ lean: async () => [] }) }) });
		kitchenOrder = {
			_id: "order-1",
			held: false,
			notes: "",
			priority: "normal",
			products: [
				{ _id: "product-1", adminApproved: true, prepared: false },
				{ _id: "product-2", adminApproved: false, prepared: false },
			],
			restaurantID: "restaurant-a",
			save: orderSave,
			state: "preparing",
			stockReserved: false,
		};
		orderFindById.mockResolvedValue(kitchenOrder);
		orderUpdateOne.mockResolvedValue({ matchedCount: 1 });
	});

	it("scopes table creation to the authenticated restaurant", async () => {
		const { POST } = await import("./table/route");
		await POST(new Request("http://localhost/api/admin/table", { method: "POST", body: JSON.stringify({ name: "Table 1", username: "ONE" }) }));
		expect(Tables).toHaveBeenCalledWith({ name: "Table 1", username: "one", restaurantID: "restaurant-a" });
	});

	it("scopes kitchen order reads and only permits preparation actions", async () => {
		const { GET } = await import("./order/route");
		await GET();
		expect(orderFind).toHaveBeenCalledWith({ restaurantID: "restaurant-a", state: { $in: ["active", "preparing", "ready"] } });

		const { POST } = await import("./order/action/route");
		const post = (action: string) =>
			POST(
				new Request("http://localhost/api/admin/order/action", {
					method: "POST",
					body: JSON.stringify({ action, orderID: "order-1" }),
				})
			);
		expect((await post("accept")).status).toBe(403);
		expect((await post("reject")).status).toBe(403);
	});

	it("lets kitchen toggle items, hold, rush and note tickets", async () => {
		const { POST } = await import("./order/action/route");
		const post = (body: Record<string, unknown>) => POST(new Request("http://localhost/api/admin/order/action", { body: JSON.stringify(body), method: "POST" }));

		expect((await post({ action: "itemToggle", orderID: "order-1", productIndex: 0 })).status).toBe(200);
		expect(orderUpdateOne).toHaveBeenCalledWith({ _id: "order-1", "products._id": "product-1" }, { $set: { "products.$.prepared": true } });
		expect(publish).toHaveBeenCalledWith("restaurant-a", "order.updated", { orderID: "order-1" });
		expect((await post({ action: "hold", orderID: "order-1" })).status).toBe(200);
		expect(kitchenOrder.held).toBe(true);
		expect((await post({ action: "rush", orderID: "order-1" })).status).toBe(200);
		expect(kitchenOrder.priority).toBe("rush");
		expect((await post({ action: "note", orderID: "order-1", note: "  no onions  " })).status).toBe(200);
		expect(kitchenOrder.notes).toBe("no onions");
		expect((await post({ action: "note", orderID: "order-1", note: "x".repeat(250) })).status).toBe(200);
		expect(kitchenOrder.notes).toHaveLength(200);
	});

	it("rejects invalid product indexes and lets kitchen cancel tickets", async () => {
		const { POST } = await import("./order/action/route");
		const post = (body: Record<string, unknown>) => POST(new Request("http://localhost/api/admin/order/action", { body: JSON.stringify(body), method: "POST" }));

		expect((await post({ action: "itemToggle", orderID: "order-1", productIndex: 5 })).status).toBe(400);
		expect((await post({ action: "itemToggle", orderID: "order-1", productIndex: "__proto__" })).status).toBe(400);
		expect((await post({ action: "itemToggle", orderID: "order-1", productIndex: null })).status).toBe(400);
		expect((await post({ action: "itemToggle", orderID: "order-1", productIndex: 1 })).status).toBe(400);
		expect((await post({ action: "rejectOnActive", orderID: "order-1" })).status).toBe(200);
		expect(kitchenOrder.state).toBe("reject");
	});
});
