/* eslint-disable react/no-danger */

import { redirect } from "next/navigation";
import Script from "next/script";
import { getServerSession } from "next-auth";
import type { ReactNode } from "react";

import { themeController } from "xtreme-ui";

import { getThemeColor } from "#utils/database/helper/getThemeColor";
import { authOptions } from "#utils/helper/authHelper";

import { dashboardRedirectPath } from "./dashboard-auth";

export const metadata = {
	title: "ServeIQ ⌘ Admin",
};
export default async function RootLayout({ children }: IRootProps) {
	const session = await getServerSession(authOptions);
	const redirectPath = dashboardRedirectPath(session);
	if (redirectPath) redirect(redirectPath);

	const themeColor = await getThemeColor();
	return (
		<>
			<Script dangerouslySetInnerHTML={{ __html: themeController({ color: themeColor }) }} id="dashboard-theme" />
			{children}
		</>
	);
}

interface IRootProps {
	children?: ReactNode;
}
