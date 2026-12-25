import { Dashboard } from '../src/web/Dashboard';
import ManageClients from '../src/web/ManageClients';
import { Admin } from '../src/web/portal/Admin';
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import App from "../src/web/App";
const mockFetch = vi.fn();
beforeEach(() => {
	mockFetch.mockReset(); sessionStorage.clear();
	vi.stubGlobal("fetch", mockFetch);
});
function reply(body: object, status = 200) {
	mockFetch.mockResolvedValueOnce(
		new Response(JSON.stringify(body), {
			status,
			headers: { "Content-Type": "application/json" },
		}),
	);
}
function open(path = "/login") {
	return render(
		<MemoryRouter initialEntries={[path]}>
			<App Dashboard={({role}) => <Dashboard role={role} Admin={Admin} manageClients={<ManageClients />} />} />
		</MemoryRouter>,
	);
}
const row = (inviteStatus: string) => ({ email: 'new@example.com', name: null, state: 'pending', registeredBy: 'admin@example.com', registeredAt: 1798000000, inviteStatus });
async function fill(label: string, value: string) {
	await userEvent.type(screen.getByLabelText(label), value);
}
it("shows both login fields and one heading", () => {
	open();
	expect(screen.getByLabelText("Email address")).toBeVisible();
	expect(screen.getByLabelText("Password")).toBeVisible();
	expect(screen.getAllByRole("heading")).toHaveLength(1);
});
it.each(["not_registered", "already_active"])(
	"preserves email after signup outcome %s",
	async (outcome) => {
		reply({ outcome });
		open("/signup");
		await fill("Email address", "client@example.com");
		await userEvent.click(screen.getByRole("button", { name: "Continue" }));
		expect(await screen.findByRole("alert")).toHaveTextContent(
			outcome === "not_registered"
				? "This email isn’t registered. Please contact the admin team to register before signing up."
				: "You already have an account. Please log in.",
		);
		expect(screen.getByLabelText("Email address")).toHaveValue(
			"client@example.com",
		);
	},
);
it("checks eligibility, blocks mismatched passwords and returns to login after signup", async () => {
	reply({ outcome: "eligible" });
  reply({challengeId:'xyz'});
	open("/signup");
	await fill("Email address", "client@example.com");
	await userEvent.click(screen.getByRole("button", { name: "Continue" }));
  await screen.findByLabelText('Verification code');
  expect(screen.queryByLabelText('Full name')).toBeNull();
  await fill('Verification code','123456');
  reply({signupToken:'grant'});
  await userEvent.click(screen.getByRole('button',{name:'Verify email'}));
	await screen.findByLabelText("Full name");
	expect(screen.getByLabelText("Email address")).toHaveAttribute("readonly");
	await fill("Full name", "Client Name");
	await fill("Mobile number", "+15555550123");
	await fill("Password", "correct horse");
	await fill("Confirm password", "wrong password");
	await userEvent.click(screen.getByRole("button", { name: "Create account" }));
	expect(screen.getByRole("alert")).toHaveTextContent(
		"Passwords don’t match. Please try again.",
	);
	expect(mockFetch).toHaveBeenCalledTimes(3);
	await userEvent.clear(screen.getByLabelText("Confirm password"));
	await fill("Confirm password", "correct horse");
	reply({});
	await userEvent.click(screen.getByRole("button", { name: "Create account" }));
	expect(await screen.findByRole("heading", { name: "Log in" })).toBeVisible();
	expect(screen.getByRole("status")).toHaveTextContent(
		"Account setup complete. Please log in.",
	);
});
it("keeps login on the page after a service failure", async () => {
	reply({ message: "Account services are not configured yet." }, 503);
	open();
	await fill("Email address", "client@example.com");
	await fill("Password", "password");
	await userEvent.click(screen.getByRole("button", { name: "Log in" }));
	expect(await screen.findByRole("alert")).toHaveTextContent(
		"Account services are not configured yet.",
	);
});
it.each(["/admin", "/client", "/reset-password", "/verify-code"])(
	"guards direct access to %s",
	async (path) => {
		reply({}, 401);
		open(path);
		expect(
			await screen.findByRole("heading", { name: "Log in" }),
		).toBeVisible();
	},
);
it("handles network failure and permits retry", async () => {
	mockFetch.mockRejectedValueOnce(new Error("offline"));
	open("/signup");
	await fill("Email address", "client@example.com");
	await userEvent.click(screen.getByRole("button", { name: "Continue" }));
	expect(await screen.findByRole("alert")).toHaveTextContent(
		"Unable to connect. Please try again.",
	);
	expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();
});
it("does not allow duplicate submissions while a request is pending", async () => {
	mockFetch.mockReturnValue(new Promise(() => {}));
	open("/signup");
	await fill("Email address", "client@example.com");
	const form = screen
		.getByRole("button", { name: "Continue" })
		.closest("form")!;
	fireEvent.submit(form);
	fireEvent.submit(form);
	await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));
});
it.each(["admin", "client"])(
	"uses backend identity for %s login and reload guard",
	async (role) => {
		reply({ role, token: "test.jwt.token" });
		reply({ role, email: "person@example.com", name: "Taylor Lee" });
		open();
		await fill("Email address", "person@example.com");
		await fill("Password", "password");
		await userEvent.click(screen.getByRole("button", { name: "Log in" }));
		expect(
			await screen.findByRole("heading", {
				name: role === "admin" ? "Admin dashboard" : "Client dashboard",
			}),
		).toBeVisible();
		expect(mockFetch.mock.calls[0][1].body).not.toContain("role");
	},
);
it("routes a client away from the admin dashboard", async () => {
	reply({ role: "client", email: "client@example.com" });
	reply({ role: "client", email: "client@example.com" });
	open("/admin");
	expect(
		await screen.findByRole("heading", { name: "Client dashboard" }),
	).toBeVisible();
});
it("keeps pending-account login on login with a signup link", async () => {
	reply({ message: "Please sign up to complete your account setup." }, 403);
	open();
	await fill("Email address", "person@example.com");
	await fill("Password", "password");
	await userEvent.click(screen.getByRole("button", { name: "Log in" }));
	expect(await screen.findByRole("alert")).toHaveTextContent(
		"Please sign up to complete your account setup.",
	);
	expect(screen.getByRole("link", { name: "Sign up" })).toBeVisible();
});
it("binds recovery to the challenge and resets only with server authorization", async () => {
	reply({ challengeId: "challenge-one" });
	open("/forgot-password");
	await fill("Email address", "client@example.com");
	await userEvent.click(
		screen.getByRole("button", { name: "Send verification code" }),
	);
	await fill("Verification code", "654321");
	reply(
		{ message: "Incorrect or expired code. Try again or request a new code." },
		400,
	);
	await userEvent.click(screen.getByRole("button", { name: "Verify code" }));
	expect(await screen.findByRole("alert")).toHaveTextContent(
		"Incorrect or expired code.",
	);
	reply({ challengeId: "challenge-two" });
	await userEvent.click(screen.getByRole("button", { name: "Resend code" }));
	expect(await screen.findByRole("status")).toHaveTextContent(
		"A new code has been sent.",
	);
	reply({ resetToken: "test-only-authorization" });
	await userEvent.click(screen.getByRole("button", { name: "Verify code" }));
	await screen.findByRole("heading", { name: "Set a new password" });
	expect(JSON.parse(mockFetch.mock.calls[3][1].body)).toEqual({
		challengeId: "challenge-two",
		code: "654321",
	});
	await fill("New password", "replacement password");
	await fill("Confirm password", "replacement password");
	reply({});
	await userEvent.click(screen.getByRole("button", { name: "Reset password" }));
	expect(await screen.findByRole("heading", { name: "Log in" })).toBeVisible();
	expect(screen.getByRole("status")).toHaveTextContent(
		"Password reset successfully. Please log in.",
	);
	expect(JSON.parse(mockFetch.mock.calls[4][1].body)).toEqual({
		resetToken: "test-only-authorization",
		password: "replacement password",
	});
});
it('lets an authenticated admin register a client email', async () => {
  reply({ role: 'admin', email: 'admin@example.com' }); reply({ clients: [] }); open('/admin'); await screen.findByText('No clients registered yet.');
  await fill('Email address', 'new@example.com'); reply({ invited: true }, 201); reply({ clients: [row('queued')] }); await userEvent.click(screen.getByRole('button', { name: 'Register client' }));
  expect(await screen.findByRole('status')).toHaveTextContent('Client registered. An invitation email is on its way.');
  expect(await screen.findByRole('cell', { name: 'new@example.com' })).toBeVisible();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(JSON.parse(mockFetch.mock.calls[2][1].body)).toEqual({ email: 'new@example.com' });
});
it('pops up when the invitation could not be sent and retries from there', async () => {
  reply({ role: 'admin', email: 'admin@example.com' }); reply({ clients: [] }); open('/admin'); await screen.findByText('No clients registered yet.');
  await fill('Email address', 'new@example.com'); reply({ invited: false }, 201); reply({ clients: [row('failed')] }); await userEvent.click(screen.getByRole('button', { name: 'Register client' }));
  const popup = await screen.findByRole('dialog', { name: 'Invitation not sent' });
  expect(popup).toHaveTextContent('new@example.com');
  reply({ invited: true }); reply({ clients: [row('queued')] }); await userEvent.click(within(popup).getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('status')).toHaveTextContent('Invitation sent to new@example.com.');
  expect(screen.queryByRole('dialog')).toBeNull();
});
it('toggles password visibility without submitting login', async () => {
  open(); await fill('Password', 'sample password');
  expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password');
  await userEvent.click(screen.getByRole('button', { name: 'Show password' }));
  expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'text');
  expect(screen.getByLabelText('Password')).toHaveValue('sample password');
  await userEvent.click(screen.getByRole('button', { name: 'Hide password' }));
  expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password'); expect(mockFetch).not.toHaveBeenCalled();
});
it('shows an accepted phone example and independent signup password toggles', async () => {
  reply({ outcome: 'eligible' }); reply({challengeId:'xyz'}); open('/signup'); await fill('Email address', 'client@example.com'); await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
  await screen.findByLabelText('Verification code');
  expect(screen.queryByLabelText('Full name')).toBeNull();
  await fill('Verification code','123456');
  reply({signupToken:'grant'});
  await userEvent.click(screen.getByRole('button',{name:'Verify email'}));
  expect(await screen.findByLabelText('Mobile number')).toHaveAttribute('placeholder', '+1 (555) 555-0123');
  const phone = screen.getByLabelText('Mobile number');
  await userEvent.type(phone, 'abc+12+3!');
  expect(phone).toHaveValue('+123');
  expect(phone).toBeInvalid();
  await userEvent.clear(phone);
  const user = userEvent.setup();
  await user.click(phone);
  await user.paste('+1 (555) 555-0123abc');
  expect(phone).toHaveValue('+1 (555) 555-0123');
  expect(phone).toBeValid();
  await userEvent.type(screen.getByLabelText('Full name'), '   ');
  expect(screen.getByLabelText('Full name')).toBeInvalid();
  await userEvent.click(screen.getByRole('button', { name: 'Show confirm password' }));
  expect(screen.getByLabelText('Confirm password')).toHaveAttribute('type', 'text'); expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password');
});
it('redirects to login when an authenticated API call rejects the session', async () => {
  sessionStorage.setItem('ethorg_token', 'old.jwt.token'); reply({ role: 'admin', email: 'admin@example.com' }); reply({ clients: [] }); open('/admin'); await screen.findByText('No clients registered yet.');
  await fill('Email address', 'new@example.com'); reply({ message: 'Your session has ended. Please log in again.' }, 401); await userEvent.click(screen.getByRole('button', { name: 'Register client' }));
  expect(await screen.findByRole('heading', { name: 'Log in' })).toBeVisible(); expect(sessionStorage.getItem('ethorg_token')).toBeNull();
});
it('verifies a domain admin email before showing signup details',async()=>{
  reply({outcome:'admin_verification_required'});reply({challengeId:'admin-challenge'});open('/signup');
  await fill('Email address','owner@ethosailsolutions.org');await userEvent.click(screen.getByRole('button',{name:'Continue'}));
  await fill('Verification code','123456');reply({signupToken:'verified-admin-authorization'});await userEvent.click(screen.getByRole('button',{name:'Verify email'}));
  expect(await screen.findByLabelText('Full name')).toBeVisible();await fill('Full name','Domain Admin');await fill('Mobile number','+15555550123');await fill('Password','original password');await fill('Confirm password','original password');reply({});await userEvent.click(screen.getByRole('button',{name:'Create account'}));
  expect(await screen.findByRole('heading',{name:'Log in'})).toBeVisible();
  expect(JSON.parse(mockFetch.mock.calls[3][1].body)).toMatchObject({signupToken:'verified-admin-authorization'});
});

it.each(["Taylor Lee", "Jordan Park"])("shows the signed-in profile for %s", async (name) => {
	const email = name.split(" ")[0].toLowerCase() + "@example.com";
	reply({ role: "client", email, name });
	open("/client");
	await userEvent.click(await screen.findByText(name));
	expect(await screen.findByLabelText("Full name")).toHaveValue(name);
	expect(screen.getByDisplayValue(email)).toBeVisible();
});

it("moves a new administrator from login to signup with the email filled in", async () => {
	reply({ message: "Please sign up to complete your account setup.", signup: true }, 403);
	open();
	await fill("Email address", "new@ethosailsolutions.org");
	await fill("Password", "anything at all");
	await userEvent.click(screen.getByRole("button", { name: "Log in" }));
	expect(await screen.findByRole("heading", { name: "Sign up" })).toBeVisible();
	expect(screen.getByLabelText("Email address")).toHaveValue("new@ethosailsolutions.org");
	expect(screen.getByRole("status")).toHaveTextContent("Please sign up to complete your account setup.");
});
