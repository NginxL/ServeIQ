import { beforeEach, describe, expect, it, vi } from "vitest";

const requireCustomerSession = vi.fn();
const reviewFind = vi.fn();
const reviewFindOneAndUpdate = vi.fn();

vi.mock("#utils/helper/authHelper", () => ({ requireCustomerSession }));
vi.mock("#utils/database/connect", () => ({ default: vi.fn() }));
vi.mock("#utils/helper/common", () => ({
	CatchNextResponse: (error: { message?: string; status?: number }) => Response.json({ message: error.message }, { status: error.status ?? 500 }),
}));
vi.mock("#utils/database/models/review", () => ({
	Reviews: { find: reviewFind, findOneAndUpdate: reviewFindOneAndUpdate },
}));

const params = Promise.resolve({ restaurant: "restaurant-a" });
const post = (body: string) => import("./route").then(({ POST }) => POST(new Request("http://localhost/api/restaurant-a/reviews", { body, method: "POST" }), { params }));

describe("restaurant reviews route", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		requireCustomerSession.mockResolvedValue({
			customer: { _id: "customer-1" },
			restaurant: { table: "table-1", username: "restaurant-a" },
			role: "customer",
		});
		reviewFind.mockReturnValue({ populate: () => ({ sort: () => ({ lean: async () => [] }) }) });
		reviewFindOneAndUpdate.mockReturnValue({ lean: async () => ({ comment: "Great", rating: 5 }) });
	});

	it("scopes review reads to the restaurant", async () => {
		const { GET } = await import("./route");
		const response = await GET(new Request("http://localhost/api/restaurant-a/reviews"), { params });
		expect(response.status).toBe(200);
		expect(reviewFind).toHaveBeenCalledWith({ restaurantID: "restaurant-a" });
	});

	it("rejects unauthenticated submissions", async () => {
		requireCustomerSession.mockRejectedValue({ message: "Authentication Required", status: 401 });
		const response = await post(JSON.stringify({ comment: "Great", rating: 5 }));
		expect(response.status).toBe(401);
	});

	it("rejects submissions for another restaurant", async () => {
		requireCustomerSession.mockResolvedValue({ customer: { _id: "customer-1" }, restaurant: { username: "restaurant-b" }, role: "customer" });
		const response = await post(JSON.stringify({ comment: "Great", rating: 5 }));
		expect(response.status).toBe(403);
	});

	it("rejects invalid payloads", async () => {
		expect((await post(JSON.stringify({ comment: "Great", rating: 6 }))).status).toBe(400);
		expect((await post(JSON.stringify({ comment: "   ", rating: 5 }))).status).toBe(400);
		expect((await post(JSON.stringify({ comment: 42, rating: 5 }))).status).toBe(400);
		expect((await post("{")).status).toBe(400);
		expect(reviewFindOneAndUpdate).not.toHaveBeenCalled();
	});

	it("upserts the customer's review", async () => {
		const response = await post(JSON.stringify({ comment: " Great ", rating: 5 }));
		expect(response.status).toBe(201);
		expect(reviewFindOneAndUpdate).toHaveBeenCalledWith(
			{ customer: "customer-1", restaurantID: "restaurant-a" },
			{ comment: "Great", rating: 5 },
			{ new: true, runValidators: true, setDefaultsOnInsert: true, upsert: true }
		);
	});
});
