import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { timingSafeEqual } from 'node:crypto';
import { afterEach } from 'vitest';
// workerd-only API; tests call the Worker from Node. password.test.ts covers the real one.
Object.assign(crypto.subtle, { timingSafeEqual });
afterEach(cleanup);
// jsdom has no modal dialogs; this opens them enough to be found and clicked.
if (globalThis.HTMLDialogElement) HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
