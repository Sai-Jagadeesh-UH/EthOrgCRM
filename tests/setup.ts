import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { timingSafeEqual } from 'node:crypto';
import { afterEach } from 'vitest';
// workerd-only API; tests call the Worker from Node. password.test.ts covers the real one.
Object.assign(crypto.subtle, { timingSafeEqual });
afterEach(cleanup);
