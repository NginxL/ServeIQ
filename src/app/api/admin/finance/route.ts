import { NextResponse } from "next/server";

import connectDB from "#utils/database/connect";
import { Expenses } from "#utils/database/models/expense";
import { Orders } from "#utils/database/models/order";
import { StaffMembers } from "#utils/database/models/staff";
import { requireAdminSession } from "#utils/helper/authHelper";
import { CatchNextResponse } from "#utils/helper/common";

const TIMEZONE = "Asia/Karachi";
const TZ_OFFSET_MS = 5 * 60 * 60 * 1000; // Pakistan Standard Time, no DST
const DAY_MS = 24 * 60 * 60 * 1000;
const RANGE_DAYS: Record<string, number> = { month: 30, today: 1, week: 7 };

const getRangeStart = (range: string) => {
	const days = RANGE_DAYS[range];
	if (!days) return null; // "all"
	const localMidnight = Math.floor((Date.now() + TZ_OFFSET_MS) / DAY_MS) * DAY_MS - TZ_OFFSET_MS;
	return new Date(localMidnight - (days - 1) * DAY_MS);
};

export async function GET(req: Request) {
	try {
		const session = await requireAdminSession();
		const range = new URL(req.url).searchParams.get("range") ?? "week";
		const start = getRangeStart(range);
		const restaurantID = session.username;
		await connectDB();

		const orderMatch = { restaurantID, state: "complete", ...(start ? { createdAt: { $gte: start } } : {}) };
		const expenseMatch = { restaurantID, ...(start ? { date: { $gte: start } } : {}) };

		const [totals, daily, topItems, expenses, payroll] = await Promise.all([
			Orders.aggregate([
				{ $match: orderMatch },
				{ $group: { _id: null, orders: { $sum: 1 }, sales: { $sum: "$orderTotal" }, tax: { $sum: "$taxTotal" } } },
			]),
			Orders.aggregate([
				{ $match: orderMatch },
				{ $group: { _id: { $dateToString: { date: "$createdAt", format: "%Y-%m-%d", timezone: TIMEZONE } }, sales: { $sum: "$orderTotal" } } },
				{ $sort: { _id: 1 } },
			]),
			Orders.aggregate([
				{ $match: orderMatch },
				{ $unwind: "$products" },
				{ $group: { _id: "$products.product", quantity: { $sum: "$products.quantity" }, sales: { $sum: { $multiply: ["$products.price", "$products.quantity"] } } } },
				{ $sort: { quantity: -1 } },
				{ $limit: 5 },
				{ $lookup: { as: "menu", foreignField: "_id", from: "menus", localField: "_id" } },
				{ $project: { name: { $ifNull: [{ $arrayElemAt: ["$menu.name", 0] }, "Removed item"] }, quantity: 1, sales: 1 } },
			]),
			Expenses.find(expenseMatch).sort({ date: -1 }).lean(),
			StaffMembers.aggregate([{ $match: { active: true, restaurantID } }, { $group: { _id: null, headcount: { $sum: 1 }, total: { $sum: "$salary" } } }]),
		]);

		const sales = totals[0]?.sales ?? 0;
		const tax = totals[0]?.tax ?? 0;
		const orders = totals[0]?.orders ?? 0;
		const expenseTotal = expenses.reduce((sum, { amount }) => sum + amount, 0);

		return NextResponse.json({
			average: orders ? Math.round(sales / orders) : 0,
			daily: daily.map(({ _id, sales }) => ({ date: _id, sales })),
			expenseTotal,
			expenses,
			netProfit: sales - expenseTotal,
			orders,
			payroll: { headcount: payroll[0]?.headcount ?? 0, monthly: payroll[0]?.total ?? 0 },
			range,
			sales,
			tax,
			topItems,
		});
	} catch (err) {
		return CatchNextResponse(err);
	}
}

export const dynamic = "force-dynamic";
