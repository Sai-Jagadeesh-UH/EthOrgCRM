import { spawnSync } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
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
const sql =
	"INSERT INTO accounts(id,email,role,state,password_hash) VALUES(?,?,'admin','active',?)";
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
		crypto.randomUUID(),
		email,
		encoded,
	],
	{ stdio: "inherit" },
);
process.exitCode = result.status ?? 1;
