"use client";

import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "xtreme-ui";

import "./kitchenDisplay.scss";

interface KitchenOrder {
	_id: string;
	createdAt: string;
	customer?: { fname: string; lname: string };
	held?: boolean;
	notes?: string;
	orderTotal: number;
	priority?: "normal" | "rush";
	products: Array<{ adminApproved: boolean; name: string; prepared?: boolean; quantity: number }>;
	state: string;
	table: string;
}

const getActiveOrders = async () => {
	const response = await fetch("/api/admin/order");
	if (!response.ok) throw new Error("Unable to load kitchen orders");

	const orders = (await response.json()) as KitchenOrder[];
	return orders.filter((order) => ["active", "preparing", "ready"].includes(order.state) && order.products.some((product) => product.adminApproved));
};

const elapsed = (createdAt: string, now: number) => {
	const minutes = Math.max(0, Math.floor((now - new Date(createdAt).getTime()) / 60_000));
	return minutes ? `${minutes} min ago` : "Just now";
};

export default function KitchenDisplay() {
	const session = useSession();
	const router = useRouter();
	const openDashboard = useCallback(() => router.push("/dashboard"), [router]);
	const audio = useRef<AudioContext | null>(null);
	const [orders, setOrders] = useState<KitchenOrder[]>([]);
	const [now, setNow] = useState(Date.now());
	const [loading, setLoading] = useState(true);
	const [busy, setBusy] = useState<string>();
	const [error, setError] = useState("");
	const [lowStock, setLowStock] = useState<string[]>([]);
	const [stateFilter, setStateFilter] = useState("all");
	const [search, setSearch] = useState("");
	const [sort, setSort] = useState<"oldest" | "newest">("oldest");

	const loadOrders = useCallback(async () => {
		try {
			setError("");
			setOrders(await getActiveOrders());
		} catch (err) {
			setError(err instanceof Error ? err.message : "Unable to load kitchen orders");
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		if (session.data?.role !== "admin" && session.data?.role !== "kitchen") return;
		loadOrders();
		const events = new EventSource("/api/events");
		const refresh = window.setInterval(loadOrders, 30_000);
		const beep = () => {
			const context = audio.current;
			if (!context) return;
			const oscillator = context.createOscillator();
			const gain = context.createGain();
			gain.gain.value = 0.05;
			oscillator.frequency.value = 880;
			oscillator.connect(gain).connect(context.destination);
			oscillator.start();
			oscillator.stop(context.currentTime + 0.15);
		};
		events.addEventListener("order.created", () => {
			beep();
			loadOrders();
		});
		events.addEventListener("order.updated", loadOrders);
		events.addEventListener("inventory.low", (event) => {
			const data = JSON.parse((event as MessageEvent).data) as { name?: string; stock?: number; unit?: string };
			setLowStock((items) => [...new Set([...items, `${data.name ?? "Ingredient"} (${data.stock ?? 0} ${data.unit ?? ""})`])]);
		});
		events.onerror = () => undefined;
		const clock = window.setInterval(() => setNow(Date.now()), 10_000);
		return () => {
			events.close();
			window.clearInterval(refresh);
			window.clearInterval(clock);
		};
	}, [loadOrders, session.data?.role]);

	useEffect(() => {
		if (session.data?.role !== "admin" && session.data?.role !== "kitchen") return;
		let active = true;
		fetch("/api/admin/inventory/alerts")
			.then((response) => (response.ok ? response.json() : []))
			.then((items: Array<{ name: string; stock: number; unit: string }>) => {
				if (!(active && Array.isArray(items))) return;
				setLowStock((current) => [...new Set([...current, ...items.map(({ name, stock, unit }) => `${name} (${stock} ${unit})`)])]);
			})
			.catch(() => undefined);
		return () => {
			active = false;
		};
	}, [session.data?.role]);

	useEffect(() => {
		const arm = () => {
			audio.current ??= new AudioContext();
			audio.current.resume().catch(() => undefined);
		};
		window.addEventListener("pointerdown", arm, { once: true });
		window.addEventListener("keydown", arm, { once: true });
		return () => {
			window.removeEventListener("pointerdown", arm);
			window.removeEventListener("keydown", arm);
		};
	}, []);

	const performAction = async (orderID: string, action: string, extra?: Record<string, unknown>) => {
		setBusy(orderID);
		try {
			const response = await fetch("/api/admin/order/action", {
				body: JSON.stringify({ action, orderID, ...extra }),
				headers: { "Content-Type": "application/json" },
				method: "POST",
			});
			const payload = (await response.json().catch(() => null)) as { message?: string } | null;
			if (!response.ok) throw new Error(payload?.message ?? "Unable to update order");
			await loadOrders();
		} catch (err) {
			setError(err instanceof Error ? err.message : "Unable to update order");
		} finally {
			setBusy(undefined);
		}
	};

	if (session.status === "loading") return <main className="kitchenDisplay">Loading kitchen...</main>;
	if (session.status !== "authenticated" || (session.data.role !== "admin" && session.data.role !== "kitchen"))
		return <main className="kitchenDisplay">Staff login required.</main>;
	if (loading) return <main className="kitchenDisplay">Loading kitchen orders...</main>;

	const needle = search.trim().toLowerCase();
	const visibleOrders = orders
		.filter((order) => stateFilter === "all" || order.state === stateFilter)
		.filter(
			(order) =>
				!needle ||
				[order.table, order.customer?.fname, order.customer?.lname, ...order.products.map((product) => product.name)].join(" ").toLowerCase().includes(needle)
		)
		.sort((a, b) => {
			const rush = Number(b.priority === "rush") - Number(a.priority === "rush");
			if (rush) return rush;
			const held = Number(a.held) - Number(b.held);
			if (held) return held;
			const delta = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
			return sort === "oldest" ? delta : -delta;
		});

	return (
		<main className="kitchenDisplay">
			<header>
				<h1>Kitchen</h1>
				<div className="headerActions">
					<p>
						{visibleOrders.length} of {orders.length} {orders.length === 1 ? "ticket" : "tickets"}
					</p>
					{session.data.role === "admin" && <Button icon="e09f" iconType="solid" label="Dashboard" onClick={openDashboard} />}
					<Button icon="f011" iconType="solid" label="Sign out" onClick={() => router.push("/logout")} />
				</div>
			</header>
			<div className="toolbar">
				<input
					aria-label="Search tickets"
					onChange={(event) => setSearch(event.target.value)}
					placeholder="Search table, guest or dish"
					type="search"
					value={search}
				/>
				<select aria-label="Filter by state" onChange={(event) => setStateFilter(event.target.value)} value={stateFilter}>
					<option value="all">All states</option>
					<option value="active">Active</option>
					<option value="preparing">Preparing</option>
					<option value="ready">Ready</option>
				</select>
				<select aria-label="Sort tickets" onChange={(event) => setSort(event.target.value as "oldest" | "newest")} value={sort}>
					<option value="oldest">Oldest first</option>
					<option value="newest">Newest first</option>
				</select>
			</div>
			{error ? <p className="error">{error}</p> : null}
			{lowStock.length ? <p className="error">Low stock: {lowStock.join(", ")}</p> : null}
			{visibleOrders.length === 0 ? (
				<p className="empty">No active orders.</p>
			) : (
				<div className="tickets">
					{visibleOrders.map((order) => {
						const items = order.products.map((product, productIndex) => ({ ...product, productIndex })).filter((product) => product.adminApproved);
						const done = items.filter((product) => product.prepared).length;
						return (
							<article className="ticket" key={order._id}>
								<div className="ticketHeader">
									<div>
										<h2>Table {order.table}</h2>
										<p>
											{order.customer?.fname} {order.customer?.lname}
										</p>
										<p>
											{done}/{items.length} items ready
										</p>
									</div>
									<div>
										<strong>{order.state === "active" ? elapsed(order.createdAt, now) : order.state}</strong>
										<div className="badges">
											{order.priority === "rush" ? <span className="badge rush">Rush</span> : null}
											{order.held ? <span className="badge held">Held</span> : null}
										</div>
									</div>
								</div>
								<ul>
									{items.map((product) => (
										<li className={product.prepared ? "done" : ""} key={product.productIndex}>
											<label>
												<input
													checked={Boolean(product.prepared)}
													disabled={busy === order._id}
													onChange={() => performAction(order._id, "itemToggle", { productIndex: product.productIndex })}
													type="checkbox"
												/>
												<span>
													{product.quantity} × {product.name}
												</span>
											</label>
										</li>
									))}
								</ul>
								<input
									className="noteInput"
									defaultValue={order.notes}
									key={`${order._id}-${order.notes ?? ""}`}
									maxLength={200}
									onBlur={(event) => {
										const note = event.target.value.trim();
										if (note !== (order.notes ?? "")) performAction(order._id, "note", { note });
									}}
									onKeyDown={(event) => {
										if (event.key === "Enter") event.currentTarget.blur();
									}}
									placeholder="Add a kitchen note"
								/>
								<div className="ticketActions">
									{order.state === "active" && (
										<button disabled={busy === order._id} onClick={() => performAction(order._id, "preparing")} type="button">
											Preparing
										</button>
									)}
									{order.state === "preparing" && (
										<button disabled={busy === order._id} onClick={() => performAction(order._id, "ready")} type="button">
											Ready
										</button>
									)}
									{order.state === "ready" && (
										<button disabled={busy === order._id} onClick={() => performAction(order._id, "complete")} type="button">
											{busy === order._id ? "Completing..." : "Complete"}
										</button>
									)}
									<button
										className="secondary"
										disabled={busy === order._id}
										onClick={() => performAction(order._id, order.held ? "unhold" : "hold")}
										type="button"
									>
										{order.held ? "Resume" : "Hold"}
									</button>
									<button
										className="secondary"
										disabled={busy === order._id}
										onClick={() => performAction(order._id, order.priority === "rush" ? "normal" : "rush")}
										type="button"
									>
										{order.priority === "rush" ? "Normal" : "Rush"}
									</button>
									<button
										className="secondary"
										disabled={busy === order._id}
										onClick={() => {
											if (confirm(`Cancel order for table ${order.table}?`)) performAction(order._id, "rejectOnActive");
										}}
										type="button"
									>
										Cancel
									</button>
								</div>
							</article>
						);
					})}
				</div>
			)}
		</main>
	);
}
