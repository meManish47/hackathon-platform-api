import supertest from 'supertest';
import app from '@/app';

export const api = supertest(app);

/** Login and return the access token */
export const loginAs = async (email: string, password: string): Promise<string> => {
  const res = await api
    .post('/api/v1/auth/login')
    .send({ email, password });
  return res.body.data.accessToken as string;
};

/** Helper to set Authorization header */
export const withToken = (token: string) => ({
  Authorization: `Bearer ${token}`,
});
