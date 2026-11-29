// Demo data seeder for ServeIQ. Writes REAL documents into MongoDB for ONE demo restaurant.
// Run:  node --env-file=.env.local scripts/seed.mjs
// Safe: only deletes/recreates data whose restaurantID === SEED_RESTAURANT (default "empire").
import bcrypt from "bcrypt";
import mongoose from "mongoose";

const RID = (process.env.SEED_RESTAURANT || "empire").toLowerCase();
const ADMIN_PASSWORD = "Demo@1234";
const KITCHEN_USER = `${RID}-kitchen`;
const KITCHEN_PASSWORD = "Kitchen@123";
const TAX = 16; // percent
const DAYS = 30;
const PKT = 5 * 3600 * 1000;

if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI missing. Run with --env-file=.env.local");

// deterministic random so every run gives the same numbers
let seed = 20261130;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const oid = () => new mongoose.Types.ObjectId();

await mongoose.connect(process.env.MONGODB_URI);
const db = mongoose.connection;
const col = (name) => db.collection(name);

// ---- clean previous demo data of this restaurant only
const old = await col("accounts").findOne({ username: RID });
for (const c of ["orders", "expenses", "staffmembers", "ingredients", "recipes", "reviews", "menus", "tables", "kitchens", "profiles"]) {
	await col(c).deleteMany({ restaurantID: RID });
}
await col("accounts").deleteMany({ username: RID });
await col("kitchens").deleteMany({ username: KITCHEN_USER });
if (old) console.log(`Replaced existing '${RID}' demo data.`);

const now = Date.now();
const at = (daysAgo, hourPKT, minute = 0) => {
	const d = new Date(now - daysAgo * 86400000);
	const localMidnight = Math.floor((d.getTime() + PKT) / 86400000) * 86400000 - PKT;
	return new Date(localMidnight + hourPKT * 3600000 + minute * 60000);
};

// ---- account, profile, kitchen, tables
const categories = ["burgers", "pizza", "karahi", "sides", "drinks", "desserts"];
const accountId = oid();
const profileId = oid();
await col("profiles").insertOne({
	_id: profileId, restaurantID: RID, name: "Empire Kitchen",
	description: "Modern Pakistani grill and fast food. Order from your table, no app needed.",
	address: "Saddar, Rawalpindi, Pakistan", categories,
	themeColor: { h: 24, s: 92, l: 50 }, avatar: "", cover: "", photos: [],
	createdAt: at(DAYS, 9), updatedAt: at(DAYS, 9), __v: 0,
});

const kitchenId = oid();
await col("kitchens").insertOne({
	_id: kitchenId, username: KITCHEN_USER, restaurantID: RID,
	password: await bcrypt.hash(KITCHEN_PASSWORD, 10), createdAt: at(DAYS, 9), updatedAt: at(DAYS, 9), __v: 0,
});

const tableDocs = Array.from({ length: 8 }, (_, i) => ({
	_id: oid(), name: `Table ${i + 1}`, username: `t${i + 1}`, restaurantID: RID, createdAt: at(DAYS, 9), updatedAt: at(DAYS, 9), __v: 0,
}));
await col("tables").insertMany(tableDocs);

// ---- menu
const menuSeed = [
	["Zinger Burger", "burgers", 650, "non-veg", "Crispy chicken fillet, mayo, lettuce"],
	["Beef Smash Burger", "burgers", 890, "non-veg", "Double beef patty, cheddar, house sauce"],
	["Veggie Burger", "burgers", 550, "veg", "Crispy vegetable patty, cheese"],
	["Chicken Tikka Pizza", "pizza", 1250, "non-veg", "Tikka chicken, onion, capsicum, mozzarella"],
	["Margherita Pizza", "pizza", 1050, "veg", "Tomato sauce and mozzarella"],
	["Chicken Karahi (Half)", "karahi", 1800, "non-veg", "Wok-cooked chicken with tomato and ginger"],
	["Mutton Karahi (Half)", "karahi", 2900, "non-veg", "Slow cooked mutton karahi"],
	["Masala Fries", "sides", 320, "veg", "Fries with chaat masala"],
	["Garlic Bread", "sides", 380, "contains-egg", "Toasted garlic butter bread"],
	["Mint Margarita", "drinks", 280, "veg", "Fresh mint and lemon cooler"],
	["Cold Coffee", "drinks", 420, "contains-egg", "Iced coffee with ice cream"],
	["Soft Drink", "drinks", 150, "veg", "330ml can"],
	["Chocolate Brownie", "desserts", 450, "contains-egg", "Warm brownie with chocolate sauce"],
	["Kheer", "desserts", 300, "veg", "Traditional rice pudding"],
];
const menus = menuSeed.map(([name, category, price, veg, description]) => ({
	_id: oid(), name: `Empire ${name}`, restaurantID: RID, description, category, price, taxPercent: TAX, veg, image: "", hidden: false,
	createdAt: at(DAYS, 9), updatedAt: at(DAYS, 9), __v: 0,
}));
await col("menus").insertMany(menus);
const byName = (n) => menus.find((m) => m.name === `Empire ${n}`);

await col("accounts").insertOne({
	_id: accountId, username: RID, email: `admin@${RID}.demo`, password: await bcrypt.hash(ADMIN_PASSWORD, 10),
	profile: profileId, kitchens: [kitchenId], tables: tableDocs.map((t) => t._id), menus: menus.map((m) => m._id),
	createdAt: at(DAYS, 9), updatedAt: at(DAYS, 9), __v: 0,
});

// ---- inventory + recipes
const ingSeed = [
	["chicken", "kg", 40, 10], ["beef mince", "kg", 25, 8], ["mutton", "kg", 18, 6], ["burger buns", "pcs", 220, 60],
	["mozzarella", "kg", 14, 5], ["pizza dough", "pcs", 60, 20], ["potatoes", "kg", 45, 15], ["cooking oil", "l", 30, 10],
	["milk", "l", 35, 12], ["coffee", "kg", 6, 2], ["cola cans", "pcs", 150, 40], ["rice", "kg", 20, 6],
];
const ingredients = ingSeed.map(([name, unit, stock, lowStockThreshold]) => ({
	_id: oid(), name, unit, stock, lowStockThreshold, restaurantID: RID, createdAt: at(DAYS, 9), updatedAt: new Date(), __v: 0,
}));
// make two items low so the low-stock alert is visible in the demo
ingredients.find((i) => i.name === "mutton").stock = 5;
ingredients.find((i) => i.name === "coffee").stock = 1.5;
await col("ingredients").insertMany(ingredients);
const ing = (n) => ingredients.find((i) => i.name === n)._id;
const recipeSeed = [
	["Zinger Burger", "chicken", 0.15], ["Zinger Burger", "burger buns", 1],
	["Beef Smash Burger", "beef mince", 0.2], ["Beef Smash Burger", "burger buns", 1],
	["Veggie Burger", "potatoes", 0.12], ["Veggie Burger", "burger buns", 1],
	["Chicken Tikka Pizza", "chicken", 0.12], ["Chicken Tikka Pizza", "mozzarella", 0.15], ["Chicken Tikka Pizza", "pizza dough", 1],
	["Margherita Pizza", "mozzarella", 0.18], ["Margherita Pizza", "pizza dough", 1],
	["Chicken Karahi (Half)", "chicken", 0.6], ["Chicken Karahi (Half)", "cooking oil", 0.08],
	["Mutton Karahi (Half)", "mutton", 0.6], ["Mutton Karahi (Half)", "cooking oil", 0.08],
	["Masala Fries", "potatoes", 0.25], ["Masala Fries", "cooking oil", 0.05],
	["Cold Coffee", "coffee", 0.02], ["Cold Coffee", "milk", 0.25],
	["Soft Drink", "cola cans", 1], ["Kheer", "milk", 0.3], ["Kheer", "rice", 0.05],
];
await col("recipes").insertMany(
	recipeSeed.map(([menu, i, quantityRequired]) => ({
		_id: oid(), restaurantID: RID, menuItemID: byName(menu)._id, ingredientID: ing(i), quantityRequired, createdAt: at(DAYS, 9), updatedAt: at(DAYS, 9), __v: 0,
	}))
);

// ---- customers (fake phones, upsert by phone)
const people = [["Ali", "Raza"], ["Sara", "Khan"], ["Usman", "Tariq"], ["Hina", "Malik"], ["Bilal", "Ahmed"], ["Ayesha", "Noor"], ["Hamza", "Sheikh"], ["Zainab", "Iqbal"], ["Fahad", "Mir"], ["Maryam", "Butt"]];
const customers = [];
for (const [i, [fname, lname]] of people.entries()) {
	const phone = `0300000${String(1000 + i)}`;
	const existing = await col("customers").findOne({ phone });
	if (existing) customers.push(existing);
	else {
		const doc = { _id: oid(), fname, lname, phone, createdAt: at(DAYS, 10), updatedAt: at(DAYS, 10), __v: 0 };
		await col("customers").insertOne(doc);
		customers.push(doc);
	}
}

// ---- orders
const mkProducts = (items, approved = true) =>
	items.map(([menu, quantity]) => {
		const m = byName(menu);
		return { _id: oid(), product: m._id, price: m.price, quantity, tax: +((m.price * TAX) / 100).toFixed(2), adminApproved: approved };
	});
const totals = (products) => ({
	orderTotal: products.reduce((s, p) => s + p.price * p.quantity, 0),
	taxTotal: +products.reduce((s, p) => s + p.tax * p.quantity, 0).toFixed(2),
});
const names = menuSeed.map((m) => m[0]);
const orders = [];
for (let day = DAYS - 1; day >= 1; day--) {
	const weekend = [0, 5, 6].includes(new Date(now - day * 86400000).getDay());
	const count = Math.round((weekend ? 20 : 12) + rnd() * 5);
	for (let n = 0; n < count; n++) {
		const items = Array.from({ length: 1 + Math.floor(rnd() * 3) }, () => [pick(names), 1 + Math.floor(rnd() * 3)]);
		const products = mkProducts(items);
		const created = at(day, 12 + Math.floor(rnd() * 11), Math.floor(rnd() * 60));
		const r = rnd();
		const state = r < 0.88 ? "complete" : r < 0.94 ? "cancel" : "reject";
		orders.push({
			_id: oid(), customer: pick(customers)._id, restaurantID: RID, table: pick(tableDocs).username, state, stockReserved: false,
			products, ...totals(products), createdAt: created, updatedAt: new Date(created.getTime() + 40 * 60000), __v: 0,
		});
	}
}
// today: some completed, plus LIVE orders for the demo
const today = (hour, minute) => at(0, hour, minute);
const liveCfg = [
	{ items: [["Zinger Burger", 2], ["Masala Fries", 1]], state: "complete", approved: true, at: today(1, 5) },
	{ items: [["Chicken Tikka Pizza", 1], ["Mint Margarita", 2]], state: "complete", approved: true, at: today(1, 40) },
	{ items: [["Beef Smash Burger", 2], ["Cold Coffee", 2]], state: "preparing", approved: true, at: new Date(now - 18 * 60000) },
	{ items: [["Chicken Karahi (Half)", 1], ["Soft Drink", 3]], state: "ready", approved: true, at: new Date(now - 30 * 60000) },
	{ items: [["Margherita Pizza", 1], ["Kheer", 2]], state: "active", approved: true, at: new Date(now - 8 * 60000) },
	{ items: [["Veggie Burger", 2], ["Garlic Bread", 1]], state: "active", approved: false, at: new Date(now - 2 * 60000) },
];
for (const [i, c] of liveCfg.entries()) {
	const products = mkProducts(c.items, c.approved);
	orders.push({
		_id: oid(), customer: customers[i % customers.length]._id, restaurantID: RID, table: tableDocs[i % tableDocs.length].username, state: c.state,
		stockReserved: c.state !== "complete", products, ...totals(products), createdAt: c.at, updatedAt: c.at, __v: 0,
	});
}
await col("orders").insertMany(orders);

// ---- reviews
const reviewSeed = [
	[5, "Ordered from the table QR, food came fast. Zinger is the best."],
	[4, "Great karahi. Service was quick, fries could be crispier."],
	[5, "Loved the digital menu and the AI helper picked a perfect dish."],
	[4, "Good pizza and nice ambience."],
	[3, "Food was good but the coffee was a bit sweet."],
];
await col("reviews").insertMany(
	reviewSeed.map(([rating, comment], i) => ({ _id: oid(), restaurantID: RID, customer: customers[i]._id, rating, comment, createdAt: at(10 - i, 20), updatedAt: at(10 - i, 20), __v: 0 }))
);

// ---- staff
const staffSeed = [
	["Imran Qureshi", "manager", "03001110001", 120000], ["Kamran Ali", "chef", "03001110002", 95000], ["Rashid Mehmood", "chef", "03001110003", 70000],
	["Nadia Hussain", "cashier", "03001110004", 55000], ["Asad Javed", "waiter", "03001110005", 40000], ["Waqas Butt", "waiter", "03001110006", 40000],
	["Sana Yousaf", "waiter", "03001110007", 38000], ["Tariq Masih", "cleaner", "03001110008", 32000],
];
const staff = staffSeed.map(([name, role, phone, salary], i) => ({
	_id: oid(), restaurantID: RID, name, role, phone, salary, active: i !== 6, joinedAt: at(200 - i * 20, 9), createdAt: at(DAYS, 9), updatedAt: at(DAYS, 9), __v: 0,
}));
await col("staffmembers").insertMany(staff);

// ---- expenses
const exp = [];
const add = (title, category, amount, daysAgo) => exp.push({ _id: oid(), restaurantID: RID, title, category, amount, date: at(daysAgo, 11), createdAt: at(daysAgo, 11), updatedAt: at(daysAgo, 11), __v: 0 });
add("Shop rent", "rent", 180000, 27);
add("Electricity bill", "utilities", 62000, 20);
add("Gas bill", "utilities", 28000, 19);
add("Chicken and mutton purchase", "ingredients", 85000, 25);
add("Vegetables and dairy", "ingredients", 34000, 18);
add("Buns and dough supplier", "ingredients", 29000, 12);
add("Meat purchase", "ingredients", 91000, 6);
add("Kitchen exhaust repair", "maintenance", 14000, 15);
add("Instagram ads", "marketing", 18000, 9);
add("Table QR stands printing", "marketing", 6500, 22);
for (const s of staff.filter((x) => x.active)) add(`Salary - ${s.name}`, "salary", s.salary, 3);
await col("expenses").insertMany(exp);

const completed = orders.filter((o) => o.state === "complete");
const sales = completed.reduce((s, o) => s + o.orderTotal, 0);
const spent = exp.reduce((s, e) => s + e.amount, 0);
console.log(`
Seeded restaurant '${RID}'
  Orders: ${orders.length} (${completed.length} complete, live: 1 preparing, 1 ready, 2 active)
  Sales (excl. tax): PKR ${sales.toLocaleString()} | Expenses: PKR ${spent.toLocaleString()} | Net: PKR ${(sales - spent).toLocaleString()}
  Staff: ${staff.length} | Ingredients: ${ingredients.length} (2 low stock) | Menu: ${menus.length} | Tables: ${tableDocs.length}

Admin login   -> username: ${RID}   password: ${ADMIN_PASSWORD}
Kitchen login -> username: ${RID}   kitchen: ${KITCHEN_USER}   password: ${KITCHEN_PASSWORD}
Customer URL  -> /${RID}?table=t1
`);
await mongoose.disconnect();
