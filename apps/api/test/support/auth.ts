import request from 'supertest';

/** Один пароль на все e2e-аккаунты: тесты проверяют поток, а не политику паролей. */
export const TEST_PASSWORD = 'test-password-123';

type Agent = ReturnType<typeof request.agent>;

export interface TestSession {
  readonly userId: string;
}

/** Регистрирует покупателя и оставляет access-cookie в агенте. */
export async function registerUser(agent: Agent, email: string): Promise<TestSession> {
  const response = await agent
    .post('/api/auth/register')
    .send({ email, password: TEST_PASSWORD })
    .expect(201);

  return { userId: response.body.user.userId as string };
}

/** Вход уже зарегистрированного аккаунта: нужен для проверки cookie/логина. */
export async function loginUser(agent: Agent, email: string): Promise<TestSession> {
  const response = await agent
    .post('/api/auth/login')
    .send({ email, password: TEST_PASSWORD })
    .expect(200);

  return { userId: response.body.user.userId as string };
}
