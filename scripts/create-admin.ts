import { spawnSync } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { drizzle } from "drizzle-orm/d1";
import { accounts } from "../src/drizzle/schema.ts";
import {
	hashPassword,
	canonicalEmail,
	validEmail,
	validPassword,
	PASSWORD_MESSAGE,
} from "../src/api/security.ts";
// Explicitly local-only. No default credentials or HTTP provisioning endpoint.
const email = canonicalEmail(process.argv[2] || "");
if (!validEmail(email))
	throw new Error("Usage: npm run admin:create -- admin@example.com");
if (!stdin.isTTY) throw new Error("Run in an interactive terminal.");
const prompt = createInterface({ input: stdin, output: stdout });
stdout.write(
	"Password is visible while typing; use a local-development password only.\n",
);
const password = await prompt.question("Local admin password: ");
prompt.close();
if (!validPassword(password)) throw new Error(PASSWORD_MESSAGE);
const encoded = await hashPassword(password);
// Builds the statement only; the cf CLI below owns the local database connection.
const { sql, params } = drizzle({} as Parameters<typeof drizzle>[0])
	.insert(accounts)
	.values({ id: crypto.randomUUID(), email, role: "admin", state: "active", password_hash: encoded })
	.toSQL();
const result = spawnSync(
	process.execPath,
	[
		"node_modules/cf/bin/cf",
		"d1",
		"raw",
		"00000000-0000-4000-8000-000000000001",
		"--local",
		"--sql",
		sql,
		"--params",
		...params.map(String),
	],
	{ stdio: "inherit" },
);
process.exitCode = result.status ?? 1;
