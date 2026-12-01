// biome-ignore-all lint/performance/noAwaitInLoops: seeding is intentionally sequential per restaurant
// Adds demo Inventory, Staff and Finance data to EXISTING demo restaurants.
// Additive only: never deletes or edits menus, accounts, orders or any existing document.
// A module is skipped for a restaurant that already has data in it.
// Run:  node --env-file=.env.local scripts/seed-modules.mjs
//       SEED_RESTAURANTS=empire node --env-file=.env.local scripts/seed-modules.mjs
import mongoose from "mongoose";

const RIDS = (process.env.SEED_RESTAURANTS || "empire,starbucks")
	.split(",")
	.map((x) => x.trim().toLowerCase())
	.filter(Boolean);
const DAYS = 30;
const PKT = 5 * 3600 * 1000;

if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI missing. Run with --env-file=.env.local");

// deterministic random so every run gives the same demo numbers
let seed = 20_261_130;
const rnd = () => {
	seed = (seed * 1_664_525 + 1_013_904_223) % 4_294_967_296;
	return seed / 4_294_967_296;
};
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const oid = () => new mongoose.Types.ObjectId();

const now = Date.now();
const at = (daysAgo, hourPKT, minute = 0) => {
	const d = new Date(now - daysAgo * 86_400_000);
	const localMidnight = Math.floor((d.getTime() + PKT) / 86_400_000) * 86_400_000 - PKT;
	return new Date(localMidnight + hourPKT * 3_600_000 + minute * 60_000);
};

const ingSeed = [
	["chicken", "kg", 38, 10],
	["mutton", "kg", 5, 6],
	["beef mince", "kg", 20, 8],
	["rice", "kg", 18, 6],
	["flour", "kg", 35, 10],
	["cooking oil", "l", 28, 10],
	["milk", "l", 30, 12],
	["coffee", "kg", 1.5, 2],
	["sugar", "kg", 25, 8],
	["chocolate", "kg", 6, 2],
	["mozzarella", "kg", 12, 5],
	["burger buns", "pcs", 180, 60],
	["potatoes", "kg", 40, 15],
	["cola cans", "pcs", 120, 40],
	["vegetables", "kg", 22, 8],
	["cream", "l", 8, 3],
	["eggs", "pcs", 200, 60],
];
const recipeRules = [
	[/chicken|tikka|zinger/i, [["chicken", 0.15]]],
	[/mutton|karahi/i, [["mutton", 0.2]]],
	[/beef|steak|smash/i, [["beef mince", 0.15]]],
	[/biryani|pulao|rice|chawal/i, [["rice", 0.2]]],
	[/roti|naan|kulcha|paratha|bread|bagel|bun|focaccia|toast|croissant|puff|pocket|muffin|roll/i, [["flour", 0.15]]],
	[
		/fries/i,
		[
			["potatoes", 0.25],
			["cooking oil", 0.05],
		],
	],
	[
		/coffee|latte|mocha|frappuccino|espresso|americano|cappuccino|cold brew|macchiato|flat white|chai|patti/i,
		[
			["coffee", 0.02],
			["milk", 0.25],
		],
	],
	[/chocolate|brownie|cookie/i, [["chocolate", 0.04]]],
	[/cream/i, [["cream", 0.1]]],
	[
		/milkshake|lassi|falooda/i,
		[
			["milk", 0.3],
			["sugar", 0.03],
		],
	],
	[
		/ice cream/i,
		[
			["milk", 0.2],
			["sugar", 0.03],
		],
	],
	[/egg|anda/i, [["eggs", 2]]],
	[/cheese|pizza/i, [["mozzarella", 0.12]]],
	[/cola|soft drink|soda/i, [["cola cans", 1]]],
	[/vegetable|daal|handi|sabzi/i, [["vegetables", 0.25]]],
];
const staffSeed = [
	["Imran Qureshi", "manager", "03001110001", 120_000],
	["Kamran Ali", "chef", "03001110002", 95_000],
	["Rashid Mehmood", "chef", "03001110003", 70_000],
	["Nadia Hussain", "cashier", "03001110004", 55_000],
	["Asad Javed", "waiter", "03001110005", 40_000],
	["Waqas Butt", "waiter", "03001110006", 40_000],
	["Sana Yousaf", "waiter", "03001110007", 38_000],
	["Tariq Masih", "cleaner", "03001110008", 32_000],
];
const people = [
	["Ali", "Raza"],
	["Sara", "Khan"],
	["Usman", "Tariq"],
	["Hina", "Malik"],
	["Bilal", "Ahmed"],
	["Ayesha", "Noor"],
	["Hamza", "Sheikh"],
	["Zainab", "Iqbal"],
	["Fahad", "Mir"],
	["Maryam", "Butt"],
];

await mongoose.connect(process.env.MONGODB_URI);
const db = mongoose.connection;
const col = (name) => db.collection(name);

for (const RID of RIDS) {
	if (!(await col("accounts").findOne({ username: RID }))) {
		console.log(`Skipped '${RID}': no such restaurant account.`);
		continue;
	}
	const menus = await col("menus").find({ restaurantID: RID }).toArray();
	if (!menus.length) {
		console.log(`Skipped '${RID}': restaurant has no menu items.`);
		continue;
	}
	const done = [];

	// ---- inventory + recipes (skipped if the restaurant already has ingredients)
	if ((await col("ingredients").countDocuments({ restaurantID: RID })) > 0) {
		done.push("inventory exists");
	} else {
		const ingredients = ingSeed.map(([name, unit, stock, lowStockThreshold]) => ({
			__v: 0,
			_id: oid(),
			createdAt: at(DAYS, 9),
			lowStockThreshold,
			name,
			restaurantID: RID,
			stock,
			unit,
			updatedAt: new Date(),
		}));
		await col("ingredients").insertMany(ingredients);
		const ing = new Map(ingredients.map((i) => [i.name, i._id]));

		const recipes = [];
		for (const menu of menus) {
			const used = new Map();
			for (const [pattern, parts] of recipeRules) {
				if (!pattern.test(menu.name)) continue;
				for (const [name, quantityRequired] of parts) if (!used.has(name)) used.set(name, quantityRequired);
			}
			for (const [name, quantityRequired] of used) {
				recipes.push({
					__v: 0,
					_id: oid(),
					createdAt: at(DAYS, 9),
					ingredientID: ing.get(name),
					menuItemID: menu._id,
					quantityRequired,
					restaurantID: RID,
					updatedAt: at(DAYS, 9),
				});
			}
		}
		await col("recipes").insertMany(recipes);
		done.push(`${ingredients.length} ingredients, ${recipes.length} recipes`);
	}

	// ---- staff (skipped if the restaurant already has staff)
	let staff = await col("staffmembers").find({ restaurantID: RID }).toArray();
	if (staff.length) {
		done.push("staff exists");
	} else {
		staff = staffSeed.map(([name, role, phone, salary], i) => ({
			__v: 0,
			_id: oid(),
			active: i !== 6,
			createdAt: at(DAYS, 9),
			joinedAt: at(200 - i * 20, 9),
			name,
			phone,
			restaurantID: RID,
			role,
			salary,
			updatedAt: at(DAYS, 9),
		}));
		await col("staffmembers").insertMany(staff);
		done.push(`${staff.length} staff`);
	}

	// ---- expenses (skipped if the restaurant already has expenses)
	if ((await col("expenses").countDocuments({ restaurantID: RID })) > 0) {
		done.push("expenses exist");
	} else {
		const expenses = [];
		const add = (title, category, amount, daysAgo) =>
			expenses.push({
				__v: 0,
				_id: oid(),
				amount,
				category,
				createdAt: at(daysAgo, 11),
				date: at(daysAgo, 11),
				restaurantID: RID,
				title,
				updatedAt: at(daysAgo, 11),
			});
		add("Shop rent", "rent", 180_000, 27);
		add("Electricity bill", "utilities", 62_000, 20);
		add("Gas bill", "utilities", 28_000, 19);
		add("Chicken and mutton purchase", "ingredients", 85_000, 25);
		add("Vegetables and dairy", "ingredients", 34_000, 18);
		add("Buns and dough supplier", "ingredients", 29_000, 12);
		add("Meat purchase", "ingredients", 91_000, 6);
		add("Kitchen exhaust repair", "maintenance", 14_000, 15);
		add("Instagram ads", "marketing", 18_000, 9);
		add("Table QR stands printing", "marketing", 6500, 22);
		for (const s of staff.filter((x) => x.active)) add(`Salary - ${s.name}`, "salary", s.salary, 3);
		await col("expenses").insertMany(expenses);
		done.push(`${expenses.length} expenses`);
	}

	// ---- completed orders (only if none in the last 14 days; feeds Finance sales)
	const recent = at(14, 0);
	if ((await col("orders").countDocuments({ createdAt: { $gte: recent }, restaurantID: RID, state: "complete" })) > 0) {
		done.push("recent sales exist");
	} else {
		const tables = await col("tables").find({ restaurantID: RID }).toArray();
		let customers = await col("customers")
			.find({ phone: /^03000001/ })
			.limit(10)
			.toArray();
		if (!customers.length) {
			customers = people.slice(0, 5).map(([fname, lname], i) => ({
				__v: 0,
				_id: oid(),
				createdAt: at(DAYS, 10),
				fname,
				lname,
				phone: `0300000${String(1000 + i)}`,
				updatedAt: at(DAYS, 10),
			}));
			await col("customers").insertMany(customers);
		}
		const sellable = menus.filter((m) => !m.hidden);
		const orders = [];
		for (let day = 13; day >= 1; day -= 1) {
			const count = 3 + Math.floor(rnd() * 4);
			for (let n = 0; n < count; n += 1) {
				const products = Array.from({ length: 1 + Math.floor(rnd() * 3) }, () => {
					const m = pick(sellable);
					const quantity = 1 + Math.floor(rnd() * 3);
					const taxPercent = m.taxPercent ?? 15;
					return {
						_id: oid(),
						adminApproved: true,
						price: m.price,
						product: m._id,
						quantity,
						tax: +((m.price * taxPercent) / 100).toFixed(2),
					};
				});
				const created = at(day, 12 + Math.floor(rnd() * 11), Math.floor(rnd() * 60));
				orders.push({
					__v: 0,
					_id: oid(),
					createdAt: created,
					customer: pick(customers)._id,
					orderTotal: products.reduce((s, p) => s + p.price * p.quantity, 0),
					products,
					restaurantID: RID,
					state: "complete",
					stockReserved: false,
					table: pick(tables).username,
					taxTotal: +products.reduce((s, p) => s + p.tax * p.quantity, 0).toFixed(2),
					updatedAt: new Date(created.getTime() + 40 * 60_000),
				});
			}
		}
		await col("orders").insertMany(orders);
		done.push(`${orders.length} completed orders (finance sales)`);
	}

	console.log(`'${RID}': ${done.join(", ")}`);
}

console.log("\nDone. Menus, accounts and existing documents were not modified.");
await mongoose.disconnect();
