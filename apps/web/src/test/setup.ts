import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// `globals: false`: автоочистка RTL не регистрируется сама, а без неё DOM течёт между тестами.
afterEach(() => {
  cleanup();
});
