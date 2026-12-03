import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import type { ChangeEvent } from "react";
import { useEffect, useRef, useState } from "react";
import { toast } from "react-toastify";
import { Avatar, Button, Spinner, Textfield } from "xtreme-ui";

import { useAdmin } from "#components/context/useContext";
import { splitStringByFirstWord } from "#utils/helper/common";

import PasswordSettings from "./PasswordSettings";
import ThemeSettings from "./ThemeSettings";
import "./settingsAccount.scss";

const MAX_FILE_BYTES = 10 * 1024 * 1024;

const SettingsAccount = () => {
	const router = useRouter();
	const { profile, profileMutate } = useAdmin();
	const session = useSession();
	const avatarInput = useRef<HTMLInputElement>(null);
	const [avatarLoading, setAvatarLoading] = useState(false);
	const [editingDetails, setEditingDetails] = useState(false);
	const [savingDetails, setSavingDetails] = useState(false);
	const [detailsForm, setDetailsForm] = useState({ name: "", address: "" });
	const [restaurantName, setRestaurantName] = useState<string[]>([]);

	useEffect(() => {
		if (profile?.name) setRestaurantName(splitStringByFirstWord(profile?.name) ?? []);
	}, [profile?.name]);

	const updateAvatar = async (avatar: string | null) => {
		setAvatarLoading(true);
		try {
			const req = await fetch("/api/admin/avatar", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ avatar }),
			});
			const res = await req.json().catch(() => null);

			if (!req.ok) return toast.error(res?.message || "Unable to update avatar");

			await profileMutate();
			toast.success(res?.message || "Avatar updated");
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Unable to update avatar");
		} finally {
			setAvatarLoading(false);
		}
	};

	const onAvatarSelect = async (event: ChangeEvent<HTMLInputElement>) => {
		const file = event.target.files?.[0];
		event.target.value = "";
		if (!file) return;
		if (file.size > MAX_FILE_BYTES) return toast.warn("Image must be under 10 MB");

		try {
			const bitmap = await createImageBitmap(file);
			const side = Math.min(bitmap.width, bitmap.height);
			const canvas = document.createElement("canvas");
			canvas.width = 256;
			canvas.height = 256;
			const context = canvas.getContext("2d");
			if (!context) {
				bitmap.close();
				return toast.error("Unable to process image");
			}
			context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 256, 256);
			bitmap.close();
			await updateAvatar(canvas.toDataURL("image/jpeg", 0.85));
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Unable to process image");
		}
	};

	const startDetailsEdit = () => {
		setDetailsForm({ name: profile?.name ?? "", address: profile?.address ?? "" });
		setEditingDetails(true);
	};

	const saveDetails = async () => {
		const name = detailsForm.name.trim();
		if (!name) return toast.warn("Restaurant name is required");

		setSavingDetails(true);
		try {
			const req = await fetch("/api/admin/profile", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ name, address: detailsForm.address }),
			});
			const res = await req.json().catch(() => null);

			if (!req.ok) return toast.error(res?.message || "Unable to update details");

			await profileMutate();
			setEditingDetails(false);
			toast.success(res?.message || "Restaurant details updated");
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Unable to update details");
		} finally {
			setSavingDetails(false);
		}
	};

	if (session.status === "loading" || !profile) return <Spinner fullpage label="Loading Account..." />;

	return (
		<div className="settingsAccount">
			<div className="profileSettingsCard">
				<button aria-label="Change avatar" className="avatarButton" disabled={avatarLoading} onClick={() => avatarInput.current?.click()} type="button">
					<Avatar className="avatar" src={profile?.avatar} />
				</button>
				<input accept="image/jpeg,image/png,image/webp" className="avatarInput" onChange={onAvatarSelect} ref={avatarInput} type="file" />
				<div className="restaurantDetails">
					{editingDetails ? (
						<div className="detailsForm">
							<Textfield
								onChange={(event: ChangeEvent<HTMLInputElement>) => setDetailsForm({ ...detailsForm, name: event.target.value })}
								onEnterKey={saveDetails}
								placeholder="Restaurant name"
								value={detailsForm.name}
							/>
							<Textfield
								onChange={(event: ChangeEvent<HTMLInputElement>) => setDetailsForm({ ...detailsForm, address: event.target.value })}
								onEnterKey={saveDetails}
								placeholder="Address"
								value={detailsForm.address}
							/>
						</div>
					) : (
						<>
							<h1 className="name">
								{restaurantName[0]} <span>{restaurantName[1]}</span>
							</h1>
							<h6 className="address">{profile?.address}</h6>
						</>
					)}
				</div>
				<div className="cardActions">
					{editingDetails ? (
						<>
							<Button aria-label="Save restaurant details" icon="f00c" iconType="solid" loading={savingDetails} onClick={saveDetails} />
							<Button
								aria-label="Cancel editing"
								disabled={savingDetails}
								icon="f00d"
								iconType="solid"
								onClick={() => setEditingDetails(false)}
								type="secondary"
							/>
						</>
					) : (
						<>
							<Button aria-label="Edit restaurant details" icon="f044" iconType="solid" onClick={startDetailsEdit} type="secondary" />
							{profile.avatar ? (
								<Button
									aria-label="Remove avatar"
									icon="f00d"
									iconType="solid"
									loading={avatarLoading}
									onClick={() => updateAvatar(null)}
									type="secondaryDanger"
								/>
							) : null}
						</>
					)}
					<Button className="logout" icon="f011" onClick={() => router.push("/logout")} />
				</div>
			</div>
			<PasswordSettings />
			<ThemeSettings />
		</div>
	);
};

export default SettingsAccount;
