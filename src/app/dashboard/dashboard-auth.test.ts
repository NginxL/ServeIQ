import { describe, expect, it } from "vitest";

import { dashboardRedirectPath } from "./dashboard-auth";

describe("dashboardRedirectPath", () => {
	it("sends unauthenticated visitors to the sign-in page", () => {
		expect(dashboardRedirectPath(null)).toBe("/");
	});

	it("sends kitchen staff to the kitchen display", () => {
		expect(dashboardRedirectPath({ role: "kitchen" })).toBe("/kitchen");
	});

	it("allows administrators to remain on the dashboard", () => {
		expect(dashboardRedirectPath({ role: "admin" })).toBeNull();
	});

	it("sends non-staff authenticated sessions back to the sign-in page", () => {
		expect(dashboardRedirectPath({ role: "customer" })).toBe("/");
		expect(dashboardRedirectPath({})).toBe("/");
	});
});
