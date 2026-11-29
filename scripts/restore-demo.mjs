// Restores the ORIGINAL Starbucks and Empire demo restaurants (menus, photos, tables, kitchen, profile, admin login)
// from the data saved in your Git history (demo-data.json).
//
// Run:  node --env-file=.env.local scripts/restore-demo.mjs          (restores "empire" only)
//       RESTORE=empire,starbucks node --env-file=.env.local scripts/restore-demo.mjs   (both)
//
// What it touches: ONLY the restaurants listed above. Other restaurants are never changed.
import { readFileSync } from "node:fs";
import bcrypt from "bcrypt";
import mongoose from "mongoose";

if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI missing. Run with --env-file=.env.local");
const data = JSON.parse(readFileSync(new URL("./demo-data.json", import.meta.url), "utf8"));
// default: only "empire" (the one the old seed script wiped). To also reset starbucks: RESTORE=empire,starbucks
const ids = (process.env.RESTORE || "empire").split(",").map((x) => x.trim().toLowerCase()).filter((x) => data[x]);
if (!ids.length) throw new Error("Nothing to restore. Use RESTORE=empire or RESTORE=empire,starbucks");
const oid = (s) => new mongoose.Types.ObjectId(s);
const now = new Date();
const stamp = { createdAt: now, updatedAt: now, __v: 0 };

await mongoose.connect(process.env.MONGODB_URI);
const col = (n) => mongoose.connection.collection(n);

// remove everything for these restaurants (menus, leftovers of the old seed script, orders that pointed to deleted menus)
for (const c of ["menus", "tables", "kitchens", "profiles", "orders", "ingredients", "recipes", "reviews", "expenses", "staffmembers"]) {
	await col(c).deleteMany({ restaurantID: { $in: ids } });
}
await col("accounts").deleteMany({ username: { $in: ids } });
for (const id of ids) await col("kitchens").deleteMany({ username: { $in: data[id].kitchens.map((k) => k.username) } });

for (const id of ids) {
	const { account, profile, kitchens, tables, menus } = data[id];

	await col("profiles").insertOne({
		_id: oid(profile._id), restaurantID: id, name: profile.name, description: profile.description, address: profile.address,
		themeColor: profile.themeColor, categories: [...new Set(profile.categories.map((c) => c.trim().toLowerCase()))],
		avatar: profile.avatar, cover: profile.cover, photos: profile.photos, ...stamp,
	});

	for (const k of kitchens) {
		await col("kitchens").insertOne({ _id: oid(k._id), username: k.username, restaurantID: id, password: await bcrypt.hash(k.password, 10), ...stamp });
	}
	await col("tables").insertMany(tables.map((t) => ({ _id: oid(t._id), name: t.name, username: t.username, restaurantID: id, ...stamp })));

	const savedMenus = [];
	let renamed = 0;
	for (const m of menus) {
		const doc = {
			_id: oid(m._id), name: m.name, restaurantID: id, description: m.description ?? "", category: m.category.trim().toLowerCase(),
			price: m.price, taxPercent: m.taxPercent ?? 15, veg: m.veg, image: m.image ?? "", hidden: Boolean(m.hidden), ...stamp,
		};
		try {
			await col("menus").insertOne(doc);
		} catch (error) {
			if (error?.code !== 11000) throw error;
			doc.name = `${m.name} (${id})`; // name already taken (menu names are unique in your DB): keep the item, rename slightly
			await col("menus").insertOne(doc);
			renamed++;
		}
		savedMenus.push(doc._id);
	}

	await col("accounts").insertOne({
		_id: oid(account._id), username: id, email: account.email, password: await bcrypt.hash(account.password, 10),
		profile: oid(profile._id), kitchens: kitchens.map((k) => oid(k._id)), tables: tables.map((t) => oid(t._id)), menus: savedMenus, ...stamp,
	});
	console.log(`Restored '${id}': ${savedMenus.length} menu items${renamed ? ` (${renamed} renamed to avoid duplicate names)` : ""}, ${tables.length} tables, ${kitchens.length} kitchen login.`);
}

console.log(`
Logins
  Starbucks admin : starbucks / starbucks@123      kitchen: starbucksKitchen1 / 123456
  Empire admin    : empire    / empire@123         kitchen: empireKitchen1    / 123456
Customer links    : /starbucks?table=0   and   /empire?table=0
`);
await mongoose.disconnect();
