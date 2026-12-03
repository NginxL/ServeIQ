import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	order: { _id: "order-1", products: [], save: vi.fn(), state: "active", stockReserved: false },
	publish: vi.fn(),
	requireCustomerSession: vi.fn(),
}));

vi.mock("#utils/helper/authHelper", () => ({ requireCustomerSession: mocks.requireCustomerSession }));
vi.mock("#utils/database/connect", () => ({ default: vi.fn() }));
vi.mock("#utils/helper/common", () => ({
	CatchNextResponse: (error: { message?: string; status?: number }) => Response.json({ message: error.message }, { status: error.status ?? 500 }),
}));
vi.mock("#utils/database/helper/inventory", () => ({ getStockRequirements: vi.fn(), releaseStock: vi.fn() }));
vi.mock("#utils/database/models/order", () => ({ Orders: { findOne: vi.fn().mockResolvedValue(mocks.order) } }));
vi.mock("#utils/realtime/bus", () => ({ publish: mocks.publish }));

describe("customer order cancellation", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.order.state = "active";
		mocks.order.stockReserved = false;
		mocks.requireCustomerSession.mockResolvedValue({ customer: { _id: "customer-1" }, restaurant: { username: "restaurant-a" } });
	});

	it("publishes an order update so kitchen tickets disappear without polling", async () => {
		const { POST } = await import("./route");
		const response = await POST();
		expect(response.status).toBe(200);
		expect(mocks.order.state).toBe("cancel");
		expect(mocks.publish).toHaveBeenCalledWith("restaurant-a", "order.updated", { orderID: "order-1" });
	});
});
