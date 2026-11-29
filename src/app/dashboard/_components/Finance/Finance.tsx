"use client";

import { type ChangeEvent, type FormEvent, type UIEvent, useState } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "react-toastify";
import useSWR from "swr";
import { Button, Icon, Spinner, Textfield } from "xtreme-ui";

import Modal from "#components/layout/Modal";
import NoContent from "#components/layout/NoContent";
import { EXPENSE_CATEGORIES } from "#utils/constants/finance";
import { fetcher } from "#utils/helper/common";

import "./finance.scss";

type TRange = "today" | "week" | "month" | "all";
type TFinance = {
	sales: number;
	tax: number;
	orders: number;
	average: number;
	expenseTotal: number;
	netProfit: number;
	payroll: { headcount: number; monthly: number };
	daily: Array<{ date: string; sales: number }>;
	topItems: Array<{ _id: string; name: string; quantity: number; sales: number }>;
	expenses: Array<{ _id: string; title: string; category: string; amount: number; date: string }>;
};

const RANGES: Array<{ label: string; value: TRange }> = [
	{ label: "Today", value: "today" },
	{ label: "7 days", value: "week" },
	{ label: "30 days", value: "month" },
	{ label: "All time", value: "all" },
];

const money = (value: number) => `PKR ${Math.round(value).toLocaleString()}`;
const today = () => new Date().toISOString().slice(0, 10);

const Finance = ({ onScroll }: TFinanceProps) => {
	const subTab = useSearchParams().get("subTab") ?? "overview";
	const [range, setRange] = useState<TRange>("week");
	const { data, isLoading, mutate } = useSWR<TFinance>(`/api/admin/finance?range=${range}`, fetcher, { refreshInterval: 30_000 });
	const [open, setOpen] = useState(false);
	const [saving, setSaving] = useState(false);
	const [form, setForm] = useState({ amount: "", category: "ingredients", date: today(), title: "" });
	const [deleting, setDeleting] = useState<TFinance["expenses"][number]>();

	const addExpense = async (event: FormEvent) => {
		event.preventDefault();
		if (!form.title.trim() || !(Number(form.amount) > 0)) return toast.warn("Title and a positive amount are required");
		setSaving(true);
		try {
			const response = await fetch("/api/admin/expense", {
				body: JSON.stringify({ ...form, amount: Number(form.amount) }),
				headers: { "Content-Type": "application/json" },
				method: "POST",
			});
			const result = await response.json().catch(() => null);
			if (!response.ok) return toast.error(result?.message ?? "Unable to add expense");
			toast.success("Expense added");
			setOpen(false);
			setForm({ amount: "", category: "ingredients", date: today(), title: "" });
			await mutate();
		} finally {
			setSaving(false);
		}
	};

	const removeExpense = async () => {
		if (!deleting) return;
		setSaving(true);
		try {
			const response = await fetch(`/api/admin/expense?id=${deleting._id}`, { method: "DELETE" });
			if (!response.ok) return toast.error((await response.json().catch(() => null))?.message ?? "Unable to delete expense");
			toast.success("Expense deleted");
			setDeleting(undefined);
			await mutate();
		} finally {
			setSaving(false);
		}
	};

	const maxDaily = Math.max(1, ...(data?.daily.map(({ sales }) => sales) ?? [0]));
	const cards = data
		? [
				{ icon: "f0d6", label: "Sales (excl. tax)", value: money(data.sales) },
				{ icon: "f201", label: "Net profit", tone: data.netProfit < 0 ? "loss" : "gain", value: money(data.netProfit) },
				{ icon: "f6d9", label: "Expenses", value: money(data.expenseTotal) },
				{ icon: "f290", label: "Completed orders", value: String(data.orders) },
				{ icon: "f080", label: "Average order", value: money(data.average) },
				{ icon: "f571", label: "Tax collected", value: money(data.tax) },
			]
		: [];

	return (
		<section className="finance" onScroll={onScroll as (event: UIEvent<HTMLElement>) => void}>
			<header className="financeHeader">
				<div>
					<p className="financeEyebrow">Money</p>
					<h1>
						{subTab === "expenses" ? "Expenses" : "Finance"} <span>{subTab === "expenses" ? "and costs" : "overview"}</span>
					</h1>
				</div>
				<div className="financeActions">
					<div className="rangeSwitch">
						{RANGES.map((item) => (
							<button className={range === item.value ? "active" : ""} key={item.value} onClick={() => setRange(item.value)} type="button">
								{item.label}
							</button>
						))}
					</div>
					{subTab === "expenses" && <Button icon="2b" iconType="solid" label="Add expense" onClick={() => setOpen(true)} />}
				</div>
			</header>

			{isLoading || !data ? (
				<Spinner fullpage label="Loading finance..." />
			) : subTab === "expenses" ? (
				<div className="financeBody">
					{data.expenses.length ? (
						<div className="expenseList">
							{data.expenses.map((expense) => (
								<article className="expenseRow" key={expense._id}>
									<div className="expenseIcon">
										<Icon code="f53a" type="solid" />
									</div>
									<div className="expenseInfo">
										<h2>{expense.title}</h2>
										<p>
											{expense.category} · {new Date(expense.date).toLocaleDateString()}
										</p>
									</div>
									<strong>{money(expense.amount)}</strong>
									<Button aria-label={`Delete ${expense.title}`} icon="f2ed" iconType="solid" onClick={() => setDeleting(expense)} type="secondaryDanger" />
								</article>
							))}
							<p className="expenseTotal">Total: {money(data.expenseTotal)}</p>
						</div>
					) : (
						<NoContent animationName="GhostNoContent" label="No expenses in this range" />
					)}
				</div>
			) : (
				<div className="financeBody">
					<div className="statGrid">
						{cards.map((card) => (
							<article className={`statCard ${card.tone ?? ""}`} key={card.label}>
								<div className="statIcon">
									<Icon code={card.icon} type="solid" />
								</div>
								<div>
									<p>{card.label}</p>
									<h2>{card.value}</h2>
								</div>
							</article>
						))}
					</div>
					<div className="financePanels">
						<article className="panel">
							<h3>Daily sales</h3>
							{data.daily.length ? (
								<div className="bars">
									{data.daily.map((day) => (
										<div className="barCol" key={day.date} title={`${day.date}: ${money(day.sales)}`}>
											<span className="bar" style={{ height: `${Math.max(4, (day.sales / maxDaily) * 100)}%` }} />
											<small>{day.date.slice(5)}</small>
										</div>
									))}
								</div>
							) : (
								<p className="muted">No completed orders in this range.</p>
							)}
						</article>
						<article className="panel">
							<h3>Top selling items</h3>
							{data.topItems.length ? (
								<ol className="topItems">
									{data.topItems.map((item) => (
										<li key={item._id}>
											<span>{item.name}</span>
											<small>{item.quantity} sold</small>
											<strong>{money(item.sales)}</strong>
										</li>
									))}
								</ol>
							) : (
								<p className="muted">Nothing sold yet.</p>
							)}
							<p className="muted payroll">
								Payroll: {money(data.payroll.monthly)} / month · {data.payroll.headcount} active staff
							</p>
						</article>
					</div>
				</div>
			)}

			{open && (
				<Modal open setOpen={(value) => !value && setOpen(false)}>
					<form className="financeModal" onSubmit={addExpense}>
						<h2>
							Add <span>expense</span>
						</h2>
						<Textfield className="financeField" onChange={(event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, title: event.target.value })} placeholder="Title" value={form.title} />
						<Textfield className="financeField" onChange={(event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, amount: event.target.value })} placeholder="Amount (PKR)" type="number" value={form.amount} />
						<select className="financeSelect" onChange={(event) => setForm({ ...form, category: event.target.value })} value={form.category}>
							{EXPENSE_CATEGORIES.map((category) => (
								<option key={category} value={category}>
									{category}
								</option>
							))}
						</select>
						<input className="financeSelect" max={today()} onChange={(event) => setForm({ ...form, date: event.target.value })} type="date" value={form.date} />
						<div className="financeModalActions">
							<Button disabled={saving} icon="f00d" iconType="solid" onClick={() => setOpen(false)} type="secondaryDanger" />
							<Button disabled={saving} label="Save" loading={saving} type="submit" />
						</div>
					</form>
				</Modal>
			)}
			{deleting && (
				<Modal open setOpen={(value) => !value && setDeleting(undefined)}>
					<div className="financeModal">
						<h2>
							Delete <span>expense?</span>
						</h2>
						<p className="muted">
							Remove “{deleting.title}” ({money(deleting.amount)})?
						</p>
						<div className="financeModalActions">
							<Button disabled={saving} label="Cancel" onClick={() => setDeleting(undefined)} type="secondary" />
							<Button disabled={saving} label="Delete" loading={saving} onClick={removeExpense} type="secondaryDanger" />
						</div>
					</div>
				</Modal>
			)}
		</section>
	);
};

export default Finance;

export interface TFinanceProps {
	onScroll: (event: UIEvent<HTMLDivElement>) => void;
}
