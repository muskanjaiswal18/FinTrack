import { test, before, after } from 'node:test';
import assert from 'node:assert';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';

// temporary database: your real data is never touched
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret';
let db, app, outbox;
const email = 'a@example.com';
const password = 'password123';
const post = (url, body) => request(app).post(url).send(body);

before(async () => {
    db = await MongoMemoryServer.create();
    await mongoose.connect(db.getUri());
    app = (await import('../app.js')).default;
    outbox = (await import('../utils/sendOtp.js')).testOutbox;
});
after(async () => {
    await mongoose.disconnect();
    await db.stop();
});

test('account is created only with the right OTP', async () => {
    assert.strictEqual((await post('/api/user/register', { name: 'A', email, password })).status, 200);
    assert.strictEqual((await post('/api/user/verify-otp', { email, otp: '000000' })).status, 400);
    const ok = await post('/api/user/verify-otp', { email, otp: outbox[email] });
    assert.strictEqual(ok.status, 201);
    assert.ok(ok.body.token);
});

test('wrong password is rejected', async () => {
    assert.strictEqual((await post('/api/user/login', { email, password: 'wrongpass1' })).status, 401);
});

test('expenses need a login', async () => {
    assert.strictEqual((await request(app).get('/api/expense/get')).status, 401);
});

test('login is rate limited', async () => {
    let status;
    for (let i = 0; i < 11; i++) status = (await post('/api/user/login', { email, password: 'wrongpass1' })).status;
    assert.strictEqual(status, 429);
});