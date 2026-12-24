import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
try {
	writeFileSync(
		new URL("../.dev.vars", import.meta.url),
		`JWT_SECRET=${randomBytes(48).toString("hex")}\n`,
		{ flag: "wx", mode: 0o600 },
	);
	console.log("Created an ignored local JWT secret.");
} catch (error) {
	if (error.code !== "EEXIST") throw error;
	console.log("Preserved existing local secrets.");
}
