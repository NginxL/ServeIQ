type DashboardSession = {
	role?: string;
} | null;

export const dashboardRedirectPath = (session: DashboardSession): "/" | "/kitchen" | null => {
	if (session?.role === "admin") return null;
	if (session?.role === "kitchen") return "/kitchen";
	return "/";
};
