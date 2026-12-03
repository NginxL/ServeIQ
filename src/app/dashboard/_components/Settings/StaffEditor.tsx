"use client";

import { type ChangeEvent, type FormEvent, useState } from "react";
import { toast } from "react-toastify";
import useSWR from "swr";
import { Button, Icon, Spinner, Textfield } from "xtreme-ui";

import Modal from "#components/layout/Modal";
import NoContent from "#components/layout/NoContent";
import { STAFF_ROLES } from "#utils/constants/finance";
import { fetcher } from "#utils/helper/common";

import "./staffEditor.scss";

type TStaffRow = { _id: string; name: string; role: string; phone?: string; salary: number; active: boolean };
type TKitchenRow = { _id: string; username: string };
const EMPTY = { name: "", phone: "", role: "waiter", salary: "" };
const EMPTY_KITCHEN = { username: "", password: "" };

const StaffEditor = () => {
	const { data, isLoading, mutate } = useSWR<TStaffRow[]>("/api/admin/staff", fetcher);
	const { data: kitchenData, mutate: mutateKitchen } = useSWR<TKitchenRow[]>("/api/admin/kitchen", fetcher);
	const [editing, setEditing] = useState<TStaffRow>();
	const [open, setOpen] = useState(false);
	const [deleting, setDeleting] = useState<TStaffRow>();
	const [form, setForm] = useState(EMPTY);
	const [loading, setLoading] = useState(false);
	const [kitchenEditing, setKitchenEditing] = useState<TKitchenRow>();
	const [kitchenOpen, setKitchenOpen] = useState(false);
	const [kitchenDeleting, setKitchenDeleting] = useState<TKitchenRow>();
	const [kitchenForm, setKitchenForm] = useState(EMPTY_KITCHEN);
	const [kitchenLoading, setKitchenLoading] = useState(false);
	const staff = Array.isArray(data) ? data : [];
	const kitchens = Array.isArray(kitchenData) ? kitchenData : [];
	const payroll = staff.filter(({ active }) => active).reduce((sum, { salary }) => sum + salary, 0);

	const openEditor = (member?: TStaffRow) => {
		setEditing(member);
		setForm(member ? { name: member.name, phone: member.phone ?? "", role: member.role, salary: String(member.salary) } : EMPTY);
		setOpen(true);
	};
	const closeEditor = () => {
		setOpen(false);
		setEditing(undefined);
	};

	const request = async (url: string, init: RequestInit, success: string) => {
		setLoading(true);
		try {
			const response = await fetch(url, { headers: { "Content-Type": "application/json" }, ...init });
			const result = await response.json().catch(() => null);
			if (!response.ok) return toast.error(result?.message ?? "Request failed");
			toast.success(success);
			await mutate();
			return true;
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Request failed");
		} finally {
			setLoading(false);
		}
	};

	const save = async (event: FormEvent) => {
		event.preventDefault();
		if (!form.name.trim()) return toast.warn("Staff name is required");
		const body = { ...form, active: editing?.active ?? true, id: editing?._id, salary: Number(form.salary || 0) };
		if (await request("/api/admin/staff", { body: JSON.stringify(body), method: editing ? "PATCH" : "POST" }, editing ? "Staff updated" : "Staff added")) closeEditor();
	};

	const toggleActive = (member: TStaffRow) =>
		request("/api/admin/staff", { body: JSON.stringify({ ...member, active: !member.active, id: member._id }), method: "PATCH" }, member.active ? "Marked inactive" : "Marked active");

	const paySalary = (member: TStaffRow) =>
		request(
			"/api/admin/expense",
			{ body: JSON.stringify({ amount: member.salary, category: "salary", title: `Salary - ${member.name}` }), method: "POST" },
			`Salary of PKR ${member.salary.toLocaleString()} recorded for ${member.name}`
		);

	const remove = async () => {
		if (deleting && (await request(`/api/admin/staff?id=${deleting._id}`, { method: "DELETE" }, "Staff removed"))) setDeleting(undefined);
	};

	const openKitchen = (login?: TKitchenRow) => {
		setKitchenEditing(login);
		setKitchenForm({ password: "", username: login?.username ?? "" });
		setKitchenOpen(true);
	};
	const closeKitchen = () => {
		setKitchenOpen(false);
		setKitchenEditing(undefined);
	};
	const kitchenRequest = async (url: string, init: RequestInit, success: string) => {
		setKitchenLoading(true);
		try {
			const response = await fetch(url, { headers: { "Content-Type": "application/json" }, ...init });
			const result = await response.json().catch(() => null);
			if (!response.ok) return toast.error(result?.message ?? "Request failed");
			toast.success(success);
			await mutateKitchen();
			return true;
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Request failed");
		} finally {
			setKitchenLoading(false);
		}
	};
	const saveKitchen = async (event: FormEvent) => {
		event.preventDefault();
		if (!kitchenForm.username.trim()) return toast.warn("Kitchen username is required");
		if (!kitchenEditing && !kitchenForm.password) return toast.warn("Kitchen password is required");
		const body = { ...kitchenForm, id: kitchenEditing?._id, ...(kitchenForm.password ? {} : { password: undefined }) };
		const saved = await kitchenRequest(
			"/api/admin/kitchen",
			{ body: JSON.stringify(body), method: kitchenEditing ? "PATCH" : "POST" },
			kitchenEditing ? "Kitchen login updated" : "Kitchen login added"
		);
		if (saved) closeKitchen();
	};
	const removeKitchen = async () => {
		if (kitchenDeleting && (await kitchenRequest(`/api/admin/kitchen?id=${kitchenDeleting._id}`, { method: "DELETE" }, "Kitchen login removed"))) setKitchenDeleting(undefined);
	};

	return (
		<section className="staffEditor">
			<header className="staffHeader">
				<div>
					<p className="staffEyebrow">Team</p>
					<h1>
						Staff <span>and payroll</span>
					</h1>
					<p className="staffSummary">
						{staff.filter(({ active }) => active).length} active · PKR {payroll.toLocaleString()} / month
					</p>
				</div>
				<Button icon="2b" iconType="solid" label="Add staff" onClick={() => openEditor()} />
			</header>
			{isLoading ? (
				<Spinner fullpage label="Loading staff..." />
			) : staff.length ? (
				<div className="staffGrid">
					{staff.map((member) => (
						<article className={`staffCard ${member.active ? "" : "inactive"}`} key={member._id}>
							<div className="staffAvatar">
								<Icon code="f007" type="solid" />
							</div>
							<div className="staffDetails">
								<h2>{member.name}</h2>
								<p>
									{member.role}
									{member.phone ? ` · ${member.phone}` : ""}
								</p>
								<p>
									PKR {member.salary.toLocaleString()} / month · {member.active ? "Active" : "Inactive"}
								</p>
							</div>
							<div className="staffActions">
								<Button aria-label={`Pay salary to ${member.name}`} disabled={loading || !member.active || member.salary <= 0} icon="f53a" iconType="solid" onClick={() => paySalary(member)} type="secondary" />
								<Button aria-label={`Toggle ${member.name}`} disabled={loading} icon="f011" iconType="solid" onClick={() => toggleActive(member)} type="secondary" />
								<Button aria-label={`Edit ${member.name}`} icon="f044" iconType="solid" onClick={() => openEditor(member)} type="secondary" />
								<Button aria-label={`Delete ${member.name}`} icon="f2ed" iconType="solid" onClick={() => setDeleting(member)} type="secondaryDanger" />
							</div>
						</article>
					))}
				</div>
			) : (
				<NoContent animationName="GhostNoContent" label="No staff yet" />
			)}

			<div className="kitchenAccess">
				<header className="staffHeader">
					<div>
						<p className="staffEyebrow">Access</p>
						<h1>
							Kitchen <span>logins</span>
						</h1>
						<p className="staffSummary">
							{kitchens.length} kitchen login{kitchens.length === 1 ? "" : "s"}
						</p>
					</div>
					<Button icon="2b" iconType="solid" label="Add login" onClick={() => openKitchen()} />
				</header>
				{kitchens.length ? (
					<div className="staffGrid">
						{kitchens.map((login) => (
							<article className="staffCard" key={login._id}>
								<div className="staffAvatar">
									<Icon code="f86b" type="solid" />
								</div>
								<div className="staffDetails">
									<h2>{login.username}</h2>
									<p>Kitchen login</p>
								</div>
								<div className="staffActions">
									<Button aria-label={`Reset password for ${login.username}`} icon="f084" iconType="solid" onClick={() => openKitchen(login)} type="secondary" />
									<Button aria-label={`Delete ${login.username}`} icon="f2ed" iconType="solid" onClick={() => setKitchenDeleting(login)} type="secondaryDanger" />
								</div>
							</article>
						))}
					</div>
				) : (
					<NoContent animationName="GhostNoContent" label="No kitchen logins yet" />
				)}
			</div>

			{open && (
				<Modal open setOpen={(value) => !value && closeEditor()}>
					<form className="staffModal" onSubmit={save}>
						<h2>
							{editing ? "Edit" : "Add"} <span>staff</span>
						</h2>
						<Textfield className="staffField" onChange={(event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, name: event.target.value })} placeholder="Full name" value={form.name} />
						<Textfield className="staffField" onChange={(event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, phone: event.target.value })} placeholder="Phone" value={form.phone} />
						<select className="staffSelect" onChange={(event) => setForm({ ...form, role: event.target.value })} value={form.role}>
							{STAFF_ROLES.map((role) => (
								<option key={role} value={role}>
									{role}
								</option>
							))}
						</select>
						<Textfield className="staffField" onChange={(event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, salary: event.target.value })} placeholder="Monthly salary (PKR)" type="number" value={form.salary} />
						<div className="staffModalActions">
							<Button disabled={loading} icon="f00d" iconType="solid" onClick={closeEditor} type="secondaryDanger" />
							<Button disabled={loading} label="Save" loading={loading} type="submit" />
						</div>
					</form>
				</Modal>
			)}
			{deleting && (
				<Modal open setOpen={(value) => !value && setDeleting(undefined)}>
					<div className="staffModal">
						<h2>
							Remove <span>staff?</span>
						</h2>
						<p className="staffMuted">Delete {deleting.name} from the team?</p>
						<div className="staffModalActions">
							<Button disabled={loading} label="Cancel" onClick={() => setDeleting(undefined)} type="secondary" />
							<Button disabled={loading} label="Delete" loading={loading} onClick={remove} type="secondaryDanger" />
						</div>
					</div>
				</Modal>
			)}
			{kitchenOpen && (
				<Modal open setOpen={(value) => !value && closeKitchen()}>
					<form className="staffModal" onSubmit={saveKitchen}>
						<h2>
							{kitchenEditing ? "Reset" : "Add"} <span>kitchen login</span>
						</h2>
						<Textfield
							className="staffField"
							onChange={(event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setKitchenForm({ ...kitchenForm, username: event.target.value })}
							placeholder="Kitchen username"
							value={kitchenForm.username}
						/>
						<Textfield
							className="staffField"
							onChange={(event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setKitchenForm({ ...kitchenForm, password: event.target.value })}
							placeholder={kitchenEditing ? "New password (leave blank to keep)" : "Password"}
							type="password"
							value={kitchenForm.password}
						/>
						<div className="staffModalActions">
							<Button disabled={kitchenLoading} icon="f00d" iconType="solid" onClick={closeKitchen} type="secondaryDanger" />
							<Button disabled={kitchenLoading} label="Save" loading={kitchenLoading} type="submit" />
						</div>
					</form>
				</Modal>
			)}
			{kitchenDeleting && (
				<Modal open setOpen={(value) => !value && setKitchenDeleting(undefined)}>
					<div className="staffModal">
						<h2>
							Remove <span>kitchen login?</span>
						</h2>
						<p className="staffMuted">Delete {kitchenDeleting.username}? Anyone signed in with it keeps access until their session expires.</p>
						<div className="staffModalActions">
							<Button disabled={kitchenLoading} label="Cancel" onClick={() => setKitchenDeleting(undefined)} type="secondary" />
							<Button disabled={kitchenLoading} label="Delete" loading={kitchenLoading} onClick={removeKitchen} type="secondaryDanger" />
						</div>
					</div>
				</Modal>
			)}
		</section>
	);
};

export default StaffEditor;
